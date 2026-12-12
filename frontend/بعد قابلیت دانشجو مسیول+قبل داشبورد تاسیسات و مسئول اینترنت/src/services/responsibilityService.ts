import { ApiError, apiFetch } from "./http";
import { getAuthSession } from "./authSession";

import type {
  BookingPolicy,
  ResponsibilityKind,
  ServiceType,
  StaffReservation,
  StudentResponsibility,
} from "../pages/Dashboards/Student/types";
import { fetchBookingResources, toServiceType } from "./reservationService";

/**
 * لایه‌ی «مسئولیت‌های دانشجو» (مسئول ماشین لباس‌شویی / جاروبرقی).
 *
 * قرارداد مورد استفاده (مسیرهای پیشنهادی بک‌اند، بخش‌های ۱۰ تا ۱۲ سند رزرو):
 * ۱. `GET  /api/organizations/{org}/my-responsibilities/`
 * ۲. `GET  /api/organizations/{org}/staff-reservations/?date=&device=&resource_type=`
 * ۳. `POST /api/organizations/{org}/staff-reservations/{id}/cancel/`
 *
 * اگر مسیر فهرست مسئولیت‌ها هنوز در بک‌اند پیاده نشده باشد، فهرست
 * `special_assignments` پاسخ ورود به‌عنوان جایگزین استفاده می‌شود.
 * ساعات فعالیت وسیله از `resources/` (سیاست واقعی رزرو) خوانده می‌شود.
 */

const KIND_LABELS: Record<ResponsibilityKind, string> = {
  washing_machine: "مسئول ماشین لباس‌شویی",
  vacuum_cleaner: "مسئول جاروبرقی",
};

/** تبدیل نوع دستگاه بک‌اند (عدد ۱/۲ یا متن) به نوع داخلی رابط کاربری. */
function toResponsibilityKind(rawType: unknown): ResponsibilityKind {
  if (typeof rawType === "number" || /^\d+$/.test(String(rawType ?? ""))) {
    return Number(rawType) === 2 ? "vacuum_cleaner" : "washing_machine";
  }

  return toServiceType(String(rawType ?? "")) === "vacuum_cleaner"
    ? "vacuum_cleaner"
    : "washing_machine";
}

/** عدد نوع دستگاه در قرارداد تخصیص مسئول: ۱ لباس‌شویی، ۲ جاروبرقی. */
function toResourceTypeId(rawType: unknown): 1 | 2 {
  return toResponsibilityKind(rawType) === "vacuum_cleaner" ? 2 : 1;
}

function toText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** یک رکورد مسئولیت خام را به مدل صفحه تبدیل می‌کند. */
function normalizeResponsibility(raw: unknown): StudentResponsibility | null {
  const item = (raw ?? {}) as Record<string, unknown>;

  const id =
    toNumber(item.id) ??
    toNumber(item.assignment_id) ??
    toNumber(item.device);

  if (id === null) return null;

  const kind = toResponsibilityKind(
    item.resource_type ?? item.resource_type_id ?? item.service_type
  );

  const deviceName =
    toText(item.device_name) ??
    toText(item.resource_name) ??
    toText(item.name) ??
    null;

  const unitLabel =
    toText(item.unit_label) ??
    toText(item.location) ??
    toText(item.floor_number) ??
    toText(item.block) ??
    null;

  return {
    id,
    kind,
    resource_type: toResourceTypeId(item.resource_type ?? item.resource_type_id),
    title: KIND_LABELS[kind],
    device_id: toNumber(item.device) ?? toNumber(item.device_id),
    device_name: deviceName,
    unit_label: unitLabel,
    is_active: item.is_active !== false,
  };
}

/**
 * مسئولیت‌های دانشجوی جاری را می‌خواند.
 * نبودِ مسئولیت (۴۰۳/۴۰۴) خطا نیست؛ فقط فهرست خالی برمی‌گردد.
 */
export async function fetchMyResponsibilities(
  organizationId: number
): Promise<StudentResponsibility[]> {
  try {
    const data = await apiFetch<
      unknown[] | { responsibilities?: unknown[]; assignments?: unknown[] }
    >(`/api/organizations/${organizationId}/my-responsibilities/`);

    const list = Array.isArray(data)
      ? data
      : (data?.responsibilities ?? data?.assignments ?? []);

    return list
      .map(normalizeResponsibility)
      .filter((item): item is StudentResponsibility => item !== null)
      .filter((item) => item.is_active);
  } catch (error) {
    // مسیر پیاده‌نشده یا کاربر بدون مسئولیت: خطا نیست.
    if (
      error instanceof ApiError &&
      (error.status === 404 || error.status === 403 || error.status === 405)
    ) {
      return responsibilitiesFromSession(organizationId);
    }

    throw error;
  }
}

/**
 * جایگزین موقت: مسئولیت‌ها از `special_assignments` پاسخ ورود.
 * فقط رکوردهای خوابگاه جاری نگه داشته می‌شوند.
 */
function responsibilitiesFromSession(
  organizationId: number
): StudentResponsibility[] {
  const assignments = getAuthSession()?.special_assignments ?? [];

  return assignments
    .filter((assignment) => assignment.organization_id === organizationId)
    .map((assignment, index) => {
      const kind = toResponsibilityKind(assignment.resource_type_id);

      return {
        id: index + 1,
        kind,
        resource_type: toResourceTypeId(assignment.resource_type_id),
        title: KIND_LABELS[kind],
        device_id: null,
        device_name: assignment.resource_name || null,
        unit_label: null,
        is_active: true,
      } satisfies StudentResponsibility;
    });
}

/** یک رزرو خام پنل مسئول را به مدل صفحه تبدیل می‌کند. */
function normalizeStaffReservation(raw: unknown): StaffReservation {
  const item = (raw ?? {}) as Record<string, unknown>;

  const rawStatus = toText(item.status) ?? "reserved";
  const status =
    rawStatus === "cancelled" || rawStatus === "completed"
      ? (rawStatus as StaffReservation["status"])
      : "reserved";

  const cancelledByRaw = (
    toText(item.cancelled_by) ??
    toText(item.cancelled_by_role) ??
    toText(item.cancelled_by_type) ??
    ""
  ).toLowerCase();

  const statusDisplay = toText(item.status_display) ?? "";
  const cancelledBy =
    cancelledByRaw.includes("staff") ||
    cancelledByRaw.includes("manager") ||
    cancelledByRaw.includes("responsib") ||
    cancelledByRaw.includes("مسئول") ||
    statusDisplay.includes("مسئول")
      ? "staff"
      : cancelledByRaw.includes("student") ||
          cancelledByRaw.includes("دانشجو") ||
          statusDisplay.includes("دانشجو")
        ? "student"
        : null;

  return {
    id: Number(item.id),
    student_name:
      toText(item.student_name) ??
      toText(item.reporter_name) ??
      toText(item.member_name) ??
      "دانشجو",
    student_number:
      toText(item.student_number) ?? toText(item.username) ?? "ثبت نشده",
    device_name:
      toText(item.device_name) ?? toText(item.resource_name) ?? "دستگاه",
    unit_label:
      toText(item.location) ??
      toText(item.unit_label) ??
      toText(item.floor_number) ??
      null,
    start_datetime:
      toText(item.start_datetime) ?? toText(item.start_time) ?? "",
    end_datetime: toText(item.end_datetime) ?? "",
    status,
    status_display: statusDisplay || null,
    cancelled_by: cancelledBy,
    can_cancel: typeof item.can_cancel === "boolean" ? item.can_cancel : undefined,
  };
}

/**
 * رزروهای روز انتخاب‌شده در حوزه مسئولیت کاربر.
 * `date` تاریخ میلادی `YYYY-MM-DD` است.
 */
export async function fetchStaffReservations(
  organizationId: number,
  responsibility: StudentResponsibility,
  dateIso: string,
  signal?: AbortSignal
): Promise<StaffReservation[]> {
  const params = new URLSearchParams({ date: dateIso });

  if (responsibility.device_id !== null) {
    params.set("device", String(responsibility.device_id));
  }

  params.set("resource_type", String(responsibility.resource_type));

  const data = await apiFetch<unknown[] | { reservations?: unknown[] }>(
    `/api/organizations/${organizationId}/staff-reservations/?${params.toString()}`,
    { signal }
  );

  const list = Array.isArray(data) ? data : (data?.reservations ?? []);

  return list
    .map(normalizeStaffReservation)
    .sort(
      (first, second) =>
        new Date(first.start_datetime).getTime() -
        new Date(second.start_datetime).getTime()
    );
}

/** لغو رزرو توسط مسئول؛ اعتبارسنجی نهایی (حضورنداشتن و مهلت) در بک‌اند است. */
export async function cancelStaffReservation(
  organizationId: number,
  reservationId: number
): Promise<void> {
  await apiFetch(
    `/api/organizations/${organizationId}/staff-reservations/${reservationId}/cancel/`,
    { method: "POST", body: {} }
  );
}

/** مهلت مجاز لغو توسط مسئول پس از شروع سانس (قرارداد: ۱۰ دقیقه). */
export const STAFF_CANCEL_GRACE_MINUTES = 10;

export type StaffCancelState = {
  allowed: boolean;
  /** دلیل غیرفعال بودن دکمه؛ برای نمایش متن راهنما. */
  reason: "not_reserved" | "too_early" | "denied" | null;
};

/**
 * آیا مسئول همین حالا می‌تواند این رزرو را لغو کند؟
 * قاعده: رزرو فعال باشد و ۱۰ دقیقه از شروع سانس گذشته باشد.
 * اگر بک‌اند `can_cancel` بفرستد، همان مقدار مرجع نهایی است.
 */
export function getStaffCancelState(
  reservation: StaffReservation,
  now: number = Date.now()
): StaffCancelState {
  if (reservation.status !== "reserved") {
    return { allowed: false, reason: "not_reserved" };
  }

  const start = new Date(reservation.start_datetime).getTime();
  const graceEnds = start + STAFF_CANCEL_GRACE_MINUTES * 60 * 1000;

  if (!Number.isNaN(start) && now < graceEnds) {
    return { allowed: false, reason: "too_early" };
  }

  if (reservation.can_cancel === false) {
    return { allowed: false, reason: "denied" };
  }

  return { allowed: true, reason: null };
}

/** سیاست فعالیت وسیله را از فهرست سیاست‌های خوابگاه پیدا می‌کند. */
export function findPolicyForResponsibility(
  policies: BookingPolicy[],
  kind: ResponsibilityKind
): BookingPolicy | null {
  const wanted = kind === "vacuum_cleaner" ? /vacuum/i : /washing/i;
  return policies.find((policy) => wanted.test(policy.resource_type)) ?? null;
}

/** برچسب فارسی نوع خدمت برای عنوان‌ها. */
export function responsibilityServiceLabel(kind: ResponsibilityKind): string {
  const serviceType: ServiceType =
    kind === "vacuum_cleaner" ? "vacuum_cleaner" : "washing_machine";

  return serviceType === "vacuum_cleaner" ? "جاروبرقی" : "ماشین لباس‌شویی";
}

/** ساعات فعالیت وسیله از سیاست بک‌اند؛ در نبود سیاست `null` برمی‌گردد. */
export async function fetchPolicyHours(
  organizationId: number,
  kind: ResponsibilityKind
): Promise<{ start: string; end: string } | null> {
  const { policies } = await fetchBookingResources(organizationId);
  const policy = findPolicyForResponsibility(policies, kind);

  if (!policy) return null;

  return { start: policy.daily_start_time, end: policy.daily_end_time };
}
