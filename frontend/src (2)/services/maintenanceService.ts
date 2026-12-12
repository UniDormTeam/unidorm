import { apiFetch, apiFetchAll } from "./http";
import type {
  FaultCategory,
  FaultRequest,
  FaultStatus,
} from "../types/maintenance";

export interface CreateMaintenanceRequestData {
  title: string;
  description: string;
  category: FaultCategory;
  room_number?: string;
  image?: File | null;
}

// ترجمه‌ی وضعیت‌ها برای حالتی که بک‌اند status_display نفرستد
const STATUS_LABELS: Record<FaultStatus, string> = {
  submitted: "در انتظار بررسی",
  approved: "تأییدشده",
  in_progress: "در حال انجام",
  resolved: "انجام‌شده",
  rejected: "ردشده",
  irrelevant: "نامرتبط",
  cancelled: "لغوشده",
};

// ترجمه‌ی دسته‌ها برای حالتی که بک‌اند category_display نفرستد
const CATEGORY_LABELS: Record<FaultCategory, string> = {
  repairs: "تعمیرات",
  facilities: "تأسیسات",
  internet: "اینترنت",
  other: "متفرقه",
};

/**
 * پاسخ خام سرور را به مدل `FaultRequest` رابط کاربری تبدیل می‌کند.
 * فیلدهای غایب با مقدار امن پر می‌شوند تا نمایش لیست هرگز خطا ندهد.
 */
function normalizeFault(raw: unknown): FaultRequest {
  const item = (raw ?? {}) as Record<string, unknown>;

  const status = (
    typeof item.status === "string" ? item.status : "submitted"
  ) as FaultStatus;

  const category = (
    typeof item.category === "string" ? item.category : "other"
  ) as FaultCategory;

  return {
    id: Number(item.id),
    title:
      typeof item.title === "string" && item.title.trim()
        ? item.title
        : "درخواست بدون عنوان",
    description: typeof item.description === "string" ? item.description : "",
    category,
    category_display:
      typeof item.category_display === "string"
        ? item.category_display
        : CATEGORY_LABELS[category],
    room_number:
      typeof item.room_number === "string"
        ? item.room_number
        : item.room_number != null
          ? String(item.room_number)
          : undefined,
    created_at: typeof item.created_at === "string" ? item.created_at : "",
    status,
    status_display:
      typeof item.status_display === "string" && item.status_display.trim()
        ? item.status_display
        : STATUS_LABELS[status],
    image: typeof item.image === "string" ? item.image : null,
    manager_note:
      typeof item.manager_note === "string" ? item.manager_note : null,
    resolved_at:
      typeof item.resolved_at === "string" ? item.resolved_at : null,
    reporter_name:
      typeof item.reporter_name === "string" ? item.reporter_name : undefined,
    student_number:
      item.student_number != null ? String(item.student_number) : undefined,
  };
}

/**
 * درخواست‌های خرابی خود دانشجو را از بک‌اند می‌خواند.
 * مرتب‌سازی از جدیدترین به قدیمی‌ترین است و همه‌ی صفحات دنبال می‌شوند.
 */
export async function fetchMyMaintenanceRequests(): Promise<FaultRequest[]> {
  const list = await apiFetchAll<unknown>(
    "/api/maintenance-requests/?ordering=-created_at"
  );

  return list.map(normalizeFault);
}

/**
 * ثبت درخواست خرابی جدید برای سازمان (خوابگاه) دانشجو.
 * داده به‌صورت `multipart/form-data` فرستاده می‌شود تا آپلود تصویر اختیاری
 * بدون تبدیل دستی پشتیبانی شود.
 */
export async function createMaintenanceRequest(
  organizationId: number,
  data: CreateMaintenanceRequestData
): Promise<FaultRequest> {
  const formData = new FormData();

  formData.append("title", data.title.trim());
  formData.append("description", data.description.trim());
  formData.append("category", data.category);

  if (data.room_number?.trim()) {
    formData.append("room_number", data.room_number.trim());
  }

  if (data.image) {
    formData.append("image", data.image);
  }

  const created = await apiFetch<unknown>(
    `/api/organizations/${organizationId}/maintenance-requests/`,
    { method: "POST", body: formData }
  );

  return normalizeFault(created);
}

/**
 * لغو درخواست خرابی توسط خود دانشجو.
 * فقط درخواست‌های رسیدگی‌نشده قابل لغو هستند و این قاعده در بک‌اند بررسی می‌شود.
 */
export async function cancelMaintenanceRequest(
  requestId: string | number
): Promise<void> {
  await apiFetch(`/api/maintenance-requests/${requestId}/cancel/`, {
    method: "POST",
    body: {},
  });
}

/** آیا این درخواست از نظر رابط کاربری قابل لغو است؟ */
export function canCancelFault(fault: FaultRequest): boolean {
  return fault.status === "submitted" || fault.status === "approved";
}
