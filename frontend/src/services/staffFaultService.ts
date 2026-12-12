import { apiFetch, apiFetchAll, getErrorMessage } from "./http";
import type {
  StaffDormitory,
  StaffFaultAction,
  StaffFaultRequest,
  StaffFaultRole,
} from "../types/staff";
import type { AuthSession } from "./authSession";

/**
 * لایه‌ی ارتباط پنل مسئول تأسیسات/اینترنت با بک‌اند.
 *
 * قرارداد (README بک‌اند):
 * - `GET /api/organizations/{org}/maintenance-requests/`
 *   برای مسئول، فقط درخواست‌های دسته‌ی خودش برمی‌گردد.
 * - `POST /api/organizations/{org}/maintenance-requests/{id}/updates/`
 *   با `new_status` تنها مسیر مجاز مسئول برای تغییر وضعیت است
 *   (PATCH برای مدیر است).
 */

const VALID_CATEGORIES: StaffFaultRequest["category"][] = [
  "repairs",
  "facilities",
  "internet",
  "other",
];

const VALID_STATUSES: StaffFaultRequest["status"][] = [
  "submitted",
  "approved",
  "in_progress",
  "resolved",
  "rejected",
  "irrelevant",
  "cancelled",
];

const STATUS_LABELS: Record<StaffFaultRequest["status"], string> = {
  submitted: "در انتظار بررسی",
  approved: "در انتظار بررسی",
  in_progress: "در حال انجام",
  resolved: "انجام‌شده",
  rejected: "ردشده",
  irrelevant: "نامرتبط",
  cancelled: "لغوشده",
};

const CATEGORY_LABELS: Record<StaffFaultRequest["category"], string> = {
  repairs: "تعمیرات",
  facilities: "تأسیسات",
  internet: "اینترنت",
  other: "متفرقه",
};

/** متن تمیز از مقدار خام؛ برای فیلدهای خالی `undefined` برمی‌گرداند. */
function toText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

/** عدد امن از مقدار خام. */
function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * خوابگاه‌های قابل دسترس برای این نقش را از نشست می‌خواند.
 * اگر عضویت با نقش خواسته‌شده پیدا نشود، همه‌ی سازمان‌های نشست استفاده می‌شوند
 * تا پنل به‌خاطر داده ناقص خالی نماند.
 */
export function resolveStaffDormitories(
  session: AuthSession | null,
  role: StaffFaultRole
): StaffDormitory[] {
  if (!session) return [];

  const organizations = Array.isArray(session.organizations)
    ? session.organizations
    : [];

  const own = organizations.filter(
    (organization) => organization.membership_role === role
  );

  const source = own.length > 0 ? own : organizations;

  const seen = new Set<number>();
  const result: StaffDormitory[] = [];

  source.forEach((organization) => {
    const id = Number(organization.organization_id);
    if (!Number.isFinite(id) || seen.has(id)) return;
    seen.add(id);
    result.push({
      id,
      name:
        toText(organization.organization_name) ?? `خوابگاه ${String(id)}`,
    });
  });

  return result;
}

/** پاسخ خام یک درخواست را به مدل پنل مسئول تبدیل می‌کند. */
function normalizeFault(
  raw: unknown,
  dormitory: StaffDormitory
): StaffFaultRequest {
  const item = (raw ?? {}) as Record<string, unknown>;

  const rawCategory =
    typeof item.category === "string" ? item.category : "other";
  const category = (VALID_CATEGORIES as string[]).includes(rawCategory)
    ? (rawCategory as StaffFaultRequest["category"])
    : "other";

  const rawStatus =
    typeof item.status === "string" ? item.status : "submitted";
  const status = (VALID_STATUSES as string[]).includes(rawStatus)
    ? (rawStatus as StaffFaultRequest["status"])
    : "submitted";

  const floor =
    toText(item.floor) ??
    toText(item.floor_number) ??
    toText(item.block) ??
    toText(item.block_number);

  return {
    id: toNumber(item.id),
    title: toText(item.title) ?? "درخواست بدون عنوان",
    description: toText(item.description) ?? "",
    category,
    category_display:
      toText(item.category_display) ?? CATEGORY_LABELS[category],
    room_number: toText(item.room_number),
    floor: toText(item.floor) ?? toText(item.floor_number),
    block: toText(item.block) ?? toText(item.block_number),
    floor_or_block: floor,
    student_name:
      toText(item.student_name) ??
      toText(item.reporter_name) ??
      toText(item.creator_name),
    student_number:
      toText(item.student_number) ?? toText(item.reporter_student_number),
    image_url: toText(item.image) ?? toText(item.image_url) ?? null,
    created_at: toText(item.created_at) ?? "",
    status,
    status_display: toText(item.status_display) ?? STATUS_LABELS[status],
    manager_note: toText(item.manager_note) ?? null,
    resolved_at: toText(item.resolved_at) ?? null,
    organizationId: dormitory.id,
    organizationName:
      toText(item.organization_name) ?? dormitory.name,
  };
}

export interface StaffRequestsResult {
  items: StaffFaultRequest[];
  /** خوابگاه‌هایی که خواندن درخواست‌هایشان ناموفق بود. */
  failures: { name: string; message: string }[];
}

/**
 * درخواست‌های همه‌ی خوابگاه‌های مسئول را می‌خواند و در یک فهرست ادغام می‌کند.
 * خطای یک خوابگاه مانع نمایش درخواست‌های بقیه نمی‌شود.
 */
export async function fetchStaffRequests(
  dormitories: StaffDormitory[],
  category: "facilities" | "internet"
): Promise<StaffRequestsResult> {
  const results = await Promise.allSettled(
    dormitories.map(async (dormitory) => {
      const list = await apiFetchAll<unknown>(
        `/api/organizations/${dormitory.id}/maintenance-requests/?ordering=-created_at`
      );

      return list
        .map((raw) => normalizeFault(raw, dormitory))
        .filter((request) => request.category === category);
    })
  );

  const items: StaffFaultRequest[] = [];
  const failures: { name: string; message: string }[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      items.push(...result.value);
      return;
    }

    failures.push({
      name: dormitories[index]?.name ?? "خوابگاه",
      message: getErrorMessage(result.reason),
    });
  });

  items.sort((a, b) => {
    const first = new Date(a.created_at).getTime();
    const second = new Date(b.created_at).getTime();
    if (Number.isNaN(first) || Number.isNaN(second)) return 0;
    return second - first;
  });

  return { items, failures };
}

/**
 * تغییر وضعیت درخواست توسط مسئول دسته.
 * پاسخ `updates/` ممکن است خود رکورد به‌روزرسانی باشد؛ اگر وضعیت معتبر
 * داخل پاسخ بود همان استفاده می‌شود، وگرنه صفحه مقدار را خودش تنظیم می‌کند.
 */
export async function updateStaffRequestStatus(
  organizationId: number,
  requestId: number,
  status: StaffFaultAction,
  authorLabel: string
): Promise<{ status?: StaffFaultRequest["status"]; status_display?: string }> {
  const response = await apiFetch<Record<string, unknown>>(
    `/api/organizations/${organizationId}/maintenance-requests/${requestId}/updates/`,
    {
      method: "POST",
      body: {
        new_status: status,
        comment:
          status === "in_progress"
            ? `درخواست توسط ${authorLabel} در حال انجام شد.`
            : `درخواست توسط ${authorLabel} نامرتبط تشخیص داده شد.`,
      },
    }
  );

  const rawStatus =
    typeof response?.status === "string" ? response.status : undefined;

  return {
    status:
      rawStatus && (VALID_STATUSES as string[]).includes(rawStatus)
        ? (rawStatus as StaffFaultRequest["status"])
        : undefined,
    status_display:
      typeof response?.status_display === "string"
        ? response.status_display
        : undefined,
  };
}
