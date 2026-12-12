import { apiFetch } from "./http";
import type {
  BookingDevice,
  BookingPolicy,
  BookingStatus,
  DeviceSlot,
  ServiceBooking,
  ServiceType,
} from "../pages/Dashboards/Student/types";

// برچسب فارسی وضعیت‌های رزرو؛ تأیید/رد در این ماژول وجود ندارد
const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  reserved: "رزرو فعال",
  cancelled: "لغوشده",
  completed: "تکمیل‌شده",
};

/** زمان ISO را به ساعت فارسی (مثلاً ۰۸:۴۵) تبدیل می‌کند. */
export function formatTimeFa(isoDateTime: string): string {
  const date = new Date(isoDateTime);

  if (Number.isNaN(date.getTime())) {
    // اگر سرور زمان را بدون تاریخ کامل داد، همان متن خام نمایش داده می‌شود.
    const timePart = isoDateTime.split("T")[1] ?? isoDateTime;
    return timePart.slice(0, 5);
  }

  return date.toLocaleTimeString("fa-IR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** تاریخ ISO را به روز و ماه فارسی تبدیل می‌کند. */
export function formatDateFa(isoDateTime: string): string {
  const date = new Date(isoDateTime);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("fa-IR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** تشخیص نوع خدمت از مقدار `resource_type` بک‌اند. */
export function toServiceType(resourceType: string): ServiceType {
  return /vacuum/i.test(resourceType)
    ? "vacuum_cleaner"
    : "washing_machine";
}

/** برچسب فارسی نوع خدمت. */
export function serviceTypeLabel(type: ServiceType): string {
  return type === "vacuum_cleaner" ? "جاروبرقی" : "ماشین لباس‌شویی";
}

/**
 * فهرست دستگاه‌ها و سیاست‌های رزرو خوابگاه را از بک‌اند می‌خواند.
 * همه‌ی دستگاه‌ها برگردانده می‌شوند؛ فیلتر «فعال» در صفحه انجام می‌شود تا
 * امکان نمایش وضعیت غیرفعال هم وجود داشته باشد.
 */
export async function fetchBookingResources(organizationId: number): Promise<{
  devices: BookingDevice[];
  policies: BookingPolicy[];
}> {
  const data = await apiFetch<{
    devices?: unknown[];
    policies?: unknown[];
  }>(`/api/organizations/${organizationId}/resources/`);

  const devices: BookingDevice[] = (data?.devices ?? []).map((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;

    return {
      id: Number(item.id),
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name
          : "دستگاه",
      resource_type:
        typeof item.resource_type === "string" ? item.resource_type : "",
      location:
        item.location != null && String(item.location).trim()
          ? String(item.location)
          : null,
      is_active: item.is_active !== false,
    };
  });

  const policies: BookingPolicy[] = (data?.policies ?? []).map((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;

    return {
      resource_type:
        typeof item.resource_type === "string" ? item.resource_type : "",
      slot_duration_minutes: Number(item.slot_duration_minutes ?? 45),
      gap_minutes: Number(item.gap_minutes ?? 0),
      max_daily_reservations: Number(item.max_daily_reservations ?? 1),
      daily_start_time: String(item.daily_start_time ?? "08:00"),
      daily_end_time: String(item.daily_end_time ?? "22:00"),
      cancellation_deadline_hours: Number(
        item.cancellation_deadline_hours ?? 2
      ),
      booking_open_day:
        item.booking_open_day != null
          ? Number(item.booking_open_day)
          : undefined,
      booking_open_time:
        item.booking_open_time != null
          ? String(item.booking_open_time)
          : undefined,
    };
  });

  return { devices, policies };
}

/**
 * سانس‌های یک دستگاه در یک تاریخ مشخص را از بک‌اند می‌خواند.
 * وضعیت آزاد/اشغال فقط از فیلد `is_available` پاسخ سرور خوانده می‌شود و
 * هیچ محاسبه‌ی محلی جای آن را نمی‌گیرد.
 */
export async function fetchDeviceSlots(
  organizationId: number,
  deviceId: number,
  dateIso: string,
  signal?: AbortSignal
): Promise<DeviceSlot[]> {
  const data = await apiFetch<{ slots?: unknown[] }>(
    `/api/organizations/${organizationId}/resources/${deviceId}/slots/?date=${encodeURIComponent(
      dateIso
    )}`,
    { signal }
  );

  return (data?.slots ?? []).map((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;

    return {
      id: Number(item.id),
      start_datetime: String(item.start_datetime ?? ""),
      end_datetime: String(item.end_datetime ?? ""),
      is_available: item.is_available === true,
    };
  });
}

/** ثبت رزرو برای یک سانس؛ هویت دانشجو از توکن خوانده می‌شود. */
export async function createReservation(slotId: number): Promise<{
  reservation_id?: number;
  status?: string;
  message?: string;
}> {
  return apiFetch(`/api/organizations/reservations/${slotId}/`, {
    method: "POST",
    body: {},
  });
}

/**
 * پاسخ خام رزرو را به مدل کارت رزرو تبدیل می‌کند.
 * فیلدهای نام‌گذاری متفاوت سرور (device_name/date/start_datetime) پوشش داده
 * می‌شوند تا تغییر جزئی serializer باعث خرابی نمایش نشود.
 */
function normalizeReservation(raw: unknown): ServiceBooking {
  const item = (raw ?? {}) as Record<string, unknown>;

  const resourceType =
    typeof item.resource_type === "string"
      ? item.resource_type
      : typeof item.service_type === "string"
        ? item.service_type
        : "";

  const serviceType = toServiceType(resourceType);

  const startDatetime = String(
    item.start_datetime ?? item.start_time ?? item.date ?? ""
  ).trim();

  const endDatetime = String(item.end_datetime ?? "").trim();

  const status = (
    typeof item.status === "string" ? item.status : "reserved"
  ) as BookingStatus;

  const deviceName =
    typeof item.device_name === "string" && item.device_name.trim()
      ? item.device_name
      : serviceTypeLabel(serviceType);

  const location =
    item.location != null && String(item.location).trim()
      ? String(item.location)
      : null;

  const dateDisplay = startDatetime
    ? formatDateFa(startDatetime)
    : typeof item.date === "string"
      ? formatDateFa(item.date)
      : "";

  return {
    id: Number(item.id),
    service_type: serviceType,
    service_title: serviceTypeLabel(serviceType),
    device_label: location ? `${deviceName} • ${location}` : deviceName,
    date_display: dateDisplay,
    time_slot: endDatetime
      ? `${formatTimeFa(startDatetime)} تا ${formatTimeFa(endDatetime)}`
      : formatTimeFa(startDatetime),
    status,
    status_display:
      typeof item.status_display === "string" && item.status_display.trim()
        ? item.status_display
        : BOOKING_STATUS_LABELS[status],
    start_datetime: startDatetime || undefined,
    end_datetime: endDatetime || undefined,
  };
}

/** رزروهای شخصی دانشجو را از بک‌اند می‌خواند. */
export async function fetchMyReservations(): Promise<ServiceBooking[]> {
  const data = await apiFetch<{
    reservations?: unknown[];
    results?: unknown[];
  }>("/api/organizations/my-reservations/");

  const list = Array.isArray(data)
    ? (data as unknown[])
    : (data?.reservations ?? data?.results ?? []);

  return list.map(normalizeReservation);
}

/** لغو رزرو توسط خود دانشجو (تا مهلت تعیین‌شده در سیاست رزرو). */
export async function cancelReservation(
  reservationId: string | number
): Promise<void> {
  await apiFetch(
    `/api/organizations/reservations/${reservationId}/cancel/`,
    { method: "POST", body: {} }
  );
}

/**
 * آیا این رزرو از نظر رابط کاربری قابل لغو است؟
 * رزرو باید فعال باشد و سانس هنوز شروع نشده باشد؛ مهلت دقیق دو ساعت را
 * بک‌اند اعمال می‌کند و پیام خطایش به کاربر نشان داده می‌شود.
 */
export function canCancelReservation(booking: ServiceBooking): boolean {
  if (booking.status !== "reserved") return false;
  if (!booking.start_datetime) return true;

  const start = new Date(booking.start_datetime);

  if (Number.isNaN(start.getTime())) return true;

  return start.getTime() > Date.now();
}

/** آیا سانس شروع شده است؟ (برای تفکیک رزروهای پیش‌رو) */
export function isUpcoming(booking: ServiceBooking): boolean {
  if (!booking.start_datetime) return true;

  const start = new Date(booking.start_datetime);

  if (Number.isNaN(start.getTime())) return true;

  return start.getTime() > Date.now();
}

/**
 * سیاست مربوط به نوع دستگاه را پیدا می‌کند.
 * اگر بک‌اند سیاستی برای این نوع نفرستد، مقادیر پیش‌فرض قرارداد استفاده می‌شود
 * تا فرم رزرو بدون داده‌ی سیاست هم کار کند.
 */
export function findPolicy(
  policies: BookingPolicy[],
  type: ServiceType
): BookingPolicy {
  const wanted = type === "vacuum_cleaner" ? /vacuum/i : /washing/i;

  const found = policies.find((policy) =>
    wanted.test(policy.resource_type)
  );

  return (
    found ?? {
      resource_type: type === "vacuum_cleaner" ? "Vacuum Cleaner" : "Washing Machine",
      slot_duration_minutes: 45,
      gap_minutes: type === "vacuum_cleaner" ? 0 : 5,
      max_daily_reservations: type === "vacuum_cleaner" ? 1 : 2,
      daily_start_time: "08:00",
      daily_end_time: "22:00",
      cancellation_deadline_hours: 2,
      booking_open_day: 3,
      booking_open_time: "08:00",
    }
  );
}
