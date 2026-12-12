import { API_BASE_URL } from "./api";
import {
  clearAuthSession,
  getAuthSession,
  getRefreshToken,
  updateTokens,
} from "./authSession";

/**
 * خطای یکپارچه‌ی لایه‌ی شبکه.
 *
 * - `status` کد HTTP پاسخ است (اگر درخواست به سرور نرسیده باشد undefined می‌ماند).
 * - `fieldErrors` خطاهای فیلد‌به‌فیلد پاسخ DRF را نگه می‌دارد تا فرم بتواند
 *   دقیقاً پیام فیلد نامعتبر را نشان دهد.
 * - `isNetworkError` یعنی درخواست اصلاً به سرور نرسیده (قطعی اینترنت، CORS یا
 *   خاموش بودن بک‌اند)؛ رابط کاربری برای این حالت پیام «ارتباط برقرار نشد» می‌دهد.
 */
export class ApiError extends Error {
  status?: number;
  fieldErrors?: Record<string, string[]>;
  isNetworkError: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      fieldErrors?: Record<string, string[]>;
      isNetworkError?: boolean;
    } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.fieldErrors = options.fieldErrors;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

/** آدرس پایه‌ی API را نرمال می‌کند (حذف اسلش انتهایی و مقدار پیش‌فرض خالی). */
export function getApiBaseUrl(): string {
  return (API_BASE_URL ?? "").replace(/\/+$/, "");
}

/** اگر مسیر مطلق (http/https) بود همان را برمی‌گرداند، وگرنه آدرس پایه را اضافه می‌کند. */
function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return `${getApiBaseUrl()}${normalizedPath}`;
}

/**
 * پیام خطای خوانا از بدنه‌ی پاسخ DRF می‌سازد.
 * ساختارهای ممکن: `{detail}`، `{message}`، `{non_field_errors: []}`،
 * `{field: [..]}` و یا آرایه‌ی ساده‌ی پیام‌ها.
 */
function extractServerMessage(data: unknown): string | null {
  if (typeof data === "string" && data.trim()) return data;

  if (Array.isArray(data)) {
    const first = data.find((item) => typeof item === "string");
    return typeof first === "string" ? first : null;
  }

  if (!data || typeof data !== "object") return null;

  const record = data as Record<string, unknown>;

  if (typeof record.detail === "string" && record.detail.trim()) {
    return record.detail;
  }

  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }

  if (Array.isArray(record.non_field_errors) && record.non_field_errors[0]) {
    return String(record.non_field_errors[0]);
  }

  // اولین پیام فیلد را برای نمایش عمومی برمی‌گردانیم و همه را در fieldErrors نگه می‌داریم.
  for (const value of Object.values(record)) {
    if (Array.isArray(value) && typeof value[0] === "string") {
      return value[0];
    }

    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }

  return null;
}

/** بدنه‌ی پاسخ را می‌خواند و در صورت وجود، خطاهای فیلدها را استخراج می‌کند. */
async function parseResponseBody(
  response: Response
): Promise<{ data: unknown; fieldErrors: Record<string, string[]> }> {
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("application/json")) {
    return { data: null, fieldErrors: {} };
  }

  let data: unknown = null;

  try {
    data = await response.json();
  } catch {
    return { data: null, fieldErrors: {} };
  }

  const fieldErrors: Record<string, string[]> = {};

  if (data && typeof data === "object" && !Array.isArray(data)) {
    for (const [key, value] of Object.entries(
      data as Record<string, unknown>
    )) {
      if (Array.isArray(value)) {
        fieldErrors[key] = value.map((item) => String(item));
      } else if (typeof value === "string") {
        fieldErrors[key] = [value];
      }
    }
  }

  return { data, fieldErrors };
}

/** پیام پیش‌فرض بر اساس کد وضعیت، وقتی سرور پیام قابل‌نمایشی برنگردانده باشد. */
function statusMessage(status: number): string {
  switch (status) {
    case 400:
      return "اطلاعات ارسالی نامعتبر یا ناقص است.";
    case 401:
      return "نشست کاربری معتبر نیست. لطفاً دوباره وارد شوید.";
    case 403:
      return "شما مجوز لازم برای انجام این عملیات را ندارید.";
    case 404:
      return "مورد درخواستی در سرور یافت نشد.";
    case 405:
      return "این عملیات برای این مسیر مجاز نیست.";
    case 409:
      return "این مورد قبلاً ثبت شده یا با درخواست دیگری تداخل دارد.";
    case 415:
      return "قالب داده ارسالی پشتیبانی نمی‌شود.";
    default:
      if (status >= 500) {
        return "خطای داخلی سرور رخ داد. لطفاً کمی بعد دوباره تلاش کنید.";
      }
      return "درخواست با خطا مواجه شد.";
  }
}

// توکن تمدید هم‌زمان فقط یک درخواست refresh می‌فرستد؛ بقیه‌ی درخواست‌ها منتظر
// همان نتیجه می‌مانند تا سرور با چند درخواست هم‌زمان بلک‌لیست نشود.
let refreshPromise: Promise<string> | null = null;

/** توکن دسترسی را با refresh token تمدید می‌کند و در نشست ذخیره می‌کند. */
async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const refresh = getRefreshToken();

    if (!refresh) {
      clearAuthSession();
      throw new ApiError("نشست شما منقضی شده است. دوباره وارد شوید.", {
        status: 401,
      });
    }

    let response: Response;

    try {
      response = await fetch(`${getApiBaseUrl()}/api/auth/token/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh }),
      });
    } catch {
      throw new ApiError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.", {
        isNetworkError: true,
      });
    }

    if (!response.ok) {
      clearAuthSession();
      throw new ApiError("نشست شما منقضی شده است. دوباره وارد شوید.", {
        status: response.status,
      });
    }

    // برخی تنظیمات Simple JWT توکن refresh را هم می‌چرخانند؛ اگر پاسخ refresh
    // جدید داشت، همان ذخیره می‌شود وگرنه refresh فعلی نگه داشته می‌شود.
    const data = (await response.json()) as {
      access?: string;
      refresh?: string;
    };

    if (!data?.access) {
      clearAuthSession();
      throw new ApiError("نشست شما منقضی شده است. دوباره وارد شوید.", {
        status: 401,
      });
    }

    updateTokens(data.access, data.refresh);
    return data.access;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export interface ApiFetchOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** بدنه‌ی JSON، یا FormData برای آپلود فایل. */
  body?: unknown;
  /** ارسال هدر Authorization؛ پیش‌فرض true. */
  auth?: boolean;
  /** تلاش دوباره پس از تمدید توکن در صورت پاسخ 401؛ پیش‌فرض true. */
  retryOnUnauthorized?: boolean;
  signal?: AbortSignal;
}

/**
 * هسته‌ی ارتباط با بک‌اند.
 *
 * - هدر Authorization را از نشست می‌گذارد.
 * - در صورت 401 یک‌بار توکن را تمدید و درخواست را تکرار می‌کند.
 * - پاسخ را JSON می‌خواند و خطاهای HTTP را با پیام فارسی و کد وضعیت پرتاب می‌کند.
 * - خطای شبکه (نرسیدن درخواست به سرور) را با `isNetworkError` مشخص می‌کند.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    auth = true,
    retryOnUnauthorized = true,
    signal,
  } = options;

  const isFormData =
    typeof FormData !== "undefined" && body instanceof FormData;

  const send = async (accessToken: string | null): Promise<Response> => {
    const headers: Record<string, string> = {};

    if (body !== undefined && !isFormData) {
      headers["Content-Type"] = "application/json";
    }

    if (auth && accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    try {
      return await fetch(buildUrl(path), {
        method,
        headers,
        body:
          body === undefined
            ? undefined
            : isFormData
              ? (body as FormData)
              : JSON.stringify(body),
        signal,
      });
    } catch {
      throw new ApiError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.", {
        isNetworkError: true,
      });
    }
  };

  const accessToken = auth ? (getAuthSession()?.tokens.access ?? null) : null;

  let response = await send(accessToken);

  if (response.status === 401 && auth && retryOnUnauthorized) {
    const freshAccessToken = await refreshAccessToken();
    response = await send(freshAccessToken);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const { data, fieldErrors } = await parseResponseBody(response);

  if (!response.ok) {
    const message =
      extractServerMessage(data) ?? statusMessage(response.status);

    throw new ApiError(message, {
      status: response.status,
      fieldErrors,
    });
  }

  return data as T;
}

/** پاسخ صفحه‌بندی‌شده‌ی DRF. */
export interface PaginatedResponse<T> {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: T[];
}

/**
 * تمام صفحات یک لیست DRF را می‌خواند و در یک آرایه برمی‌گرداند.
 * اگر بک‌اند صفحه‌بندی نداشته باشد و مستقیماً آرایه بدهد هم پشتیبانی می‌شود.
 */
export async function apiFetchAll<T>(
  path: string,
  options: ApiFetchOptions = {},
  maxPages = 20
): Promise<T[]> {
  const items: T[] = [];
  let nextUrl: string | null = path;
  let pageCount = 0;

  while (nextUrl && pageCount < maxPages) {
    const data: PaginatedResponse<T> | T[] = await apiFetch<
      PaginatedResponse<T> | T[]
    >(nextUrl, {
      ...options,
      // صفحه‌های بعدی آدرس کامل دارند؛ auth و هدرها فرق نمی‌کند.
      method: "GET",
    });

    if (Array.isArray(data)) {
      items.push(...data);
      break;
    }

    if (Array.isArray(data?.results)) {
      items.push(...data.results);
    }

    nextUrl = data?.next ?? null;
    pageCount += 1;
  }

  return items;
}

/**
 * پیام مناسب برای نمایش به کاربر از هر خطای دریافتی.
 * خطای شبکه پیام جداگانه دارد تا کاربر بداند مشکل اتصال است.
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.isNetworkError) {
      return "ارتباط با سرور برقرار نشد. اتصال اینترنت یا سرور را بررسی کنید.";
    }
    return error.message;
  }

  if (error instanceof TypeError) {
    return "ارتباط با سرور برقرار نشد. اتصال اینترنت یا سرور را بررسی کنید.";
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "خطای غیرمنتظره‌ای رخ داد.";
}
