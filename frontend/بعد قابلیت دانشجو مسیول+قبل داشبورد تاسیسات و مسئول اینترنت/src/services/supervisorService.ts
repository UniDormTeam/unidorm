import { apiFetch, apiFetchAll } from "./http";
import type {
  DeviceSlotItem,
  DormAnnouncementItem,
  DormResourceDevice,
  DormResourcePolicy,
  OrganizationMemberOption,
  StaffAssignmentRecord,
  SupervisorActionableStatus,
  SupervisorFaultRequest,
  SupervisorRequestCategory,
  SupervisorRequestStatus,
} from "../types/supervisor";

/**
 * لایه‌ی ارتباط پنل سرپرست با بک‌اند.
 * همه‌ی درخواست‌ها از `apiFetch` مشترک استفاده می‌کنند تا تمدید خودکار توکن،
 * پارس خطاهای DRF و تشخیص خطای شبکه یکسان باشد.
 */

const VALID_CATEGORIES: SupervisorRequestCategory[] = [
  "repairs",
  "facilities",
  "internet",
  "other",
];

const VALID_STATUSES: SupervisorRequestStatus[] = [
  "submitted",
  "approved",
  "in_progress",
  "resolved",
  "rejected",
  "irrelevant",
  "cancelled",
];

/** رشته‌ی تمیز از مقدار خام؛ برای فیلدهای اختیاری `undefined` برمی‌گرداند. */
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
 * پاسخ خام یک درخواست خرابی را به مدل رابط کاربری تبدیل می‌کند.
 * محل درخواست ممکن است در `floor`، `block` یا فیلدهای ترکیبی بک‌اند باشد؛
 * مقدار اول موجود برای فیلتر و گروه‌بندی بر اساس طبقه نگه داشته می‌شود.
 */
function normalizeFault(raw: unknown): SupervisorFaultRequest {
  const item = (raw ?? {}) as Record<string, unknown>;

  const rawCategory = typeof item.category === "string" ? item.category : "other";
  const category = (VALID_CATEGORIES as string[]).includes(rawCategory)
    ? (rawCategory as SupervisorRequestCategory)
    : "other";

  const rawStatus = typeof item.status === "string" ? item.status : "submitted";
  const status = (VALID_STATUSES as string[]).includes(rawStatus)
    ? (rawStatus as SupervisorRequestStatus)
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
    category_display: toText(item.category_display),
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
    image_url:
      toText(item.image) ?? toText(item.image_url) ?? null,
    created_at: toText(item.created_at) ?? "",
    status,
    status_display: toText(item.status_display),
    manager_note: toText(item.manager_note) ?? null,
    resolved_at: toText(item.resolved_at) ?? null,
  };
}

/**
 * همه‌ی درخواست‌های خرابی یک خوابگاه را برای مدیر/سرپرست می‌خواند.
 * صفحه‌بندی DRF تا آخر دنبال می‌شود تا فیلترهای سمت کاربر کامل باشند.
 */
export async function fetchOrganizationRequests(
  organizationId: number
): Promise<SupervisorFaultRequest[]> {
  const list = await apiFetchAll<unknown>(
    `/api/organizations/${organizationId}/maintenance-requests/?ordering=-created_at`
  );

  return list.map(normalizeFault);
}

/**
 * تغییر وضعیت یک درخواست خرابی توسط سرپرست (در حال بررسی / انجام‌شده).
 * طبق قرارداد، مدیر سازمان مجاز به PATCH روی همین مسیر است.
 */
export async function updateOrganizationRequestStatus(
  organizationId: number,
  requestId: number,
  status: SupervisorActionableStatus
): Promise<SupervisorFaultRequest> {
  const updated = await apiFetch<unknown>(
    `/api/organizations/${organizationId}/maintenance-requests/${requestId}/`,
    {
      method: "PATCH",
      body: { status },
    }
  );

  return normalizeFault(updated);
}

/**
 * اعضای دانشجوی سازمان را می‌خواند.
 * برای تطبیق شماره دانشجویی مسئول جدید و نمایش نام تأییدشده استفاده می‌شود.
 */
export async function fetchOrganizationStudentMembers(
  organizationId: number
): Promise<OrganizationMemberOption[]> {
  const list = await apiFetchAll<unknown>(
    `/api/organizations/${organizationId}/members/?role=student`
  );

  return list.map((raw) => {
    const m = (raw ?? {}) as Record<string, unknown>;
    const firstLast = [toText(m.first_name), toText(m.last_name)]
      .filter(Boolean)
      .join(" ");

    return {
      id: toNumber(m.id),
      user_id: m.user_id != null ? toNumber(m.user_id) : undefined,
      full_name:
        toText(m.full_name) ?? (firstLast || toText(m.username) || "دانشجو"),
      student_number:
        toText(m.student_number) ??
        toText(m.username) ??
        undefined,
      membership_role: toText(m.membership_role) ?? "student",
      room_number: toText(m.room_number),
      building: toText(m.building),
      floor: toText(m.floor) ?? toText(m.floor_number),
    };
  });
}

/** یک دستگاه را از پاسخ خام بک‌اند به مدل رابط کاربری تبدیل می‌کند. */
function normalizeDevice(raw: unknown): DormResourceDevice {
  const device = (raw ?? {}) as Record<string, unknown>;

  return {
    id: toNumber(device.id),
    name: toText(device.name) ?? "دستگاه بدون نام",
    resource_type: toText(device.resource_type) ?? "",
    location: toText(device.location) ?? null,
    is_active: device.is_active !== false,
  };
}

/**
 * فهرست دستگاه‌ها و سیاست‌های رزرو خوابگاه را می‌خواند.
 * همان endpoint مشترک دانشجو؛ پاسخ شامل `devices` و `policies` است.
 */
export async function fetchOrganizationResources(organizationId: number): Promise<{
  devices: DormResourceDevice[];
  policies: DormResourcePolicy[];
}> {
  const data = await apiFetch<Record<string, unknown>>(
    `/api/organizations/${organizationId}/resources/`
  );

  const devices = Array.isArray(data?.devices)
    ? data.devices.map(normalizeDevice)
    : [];

  const policies = Array.isArray(data?.policies)
    ? (data.policies as DormResourcePolicy[])
    : [];

  return { devices, policies };
}

/**
 * فعال یا غیرفعال کردن یک دستگاه.
 * دستگاه غیرفعال برای رزرو جدید در دسترس نیست ولی رزروهای قبلی حذف نمی‌شوند.
 */
export async function setOrganizationResourceActive(
  organizationId: number,
  deviceId: number,
  isActive: boolean
): Promise<DormResourceDevice> {
  const updated = await apiFetch<unknown>(
    `/api/organizations/${organizationId}/resources/${deviceId}/`,
    {
      method: "PATCH",
      body: { is_active: isActive },
    }
  );

  return normalizeDevice(updated);
}

/**
 * افزودن دستگاه جدید به خوابگاه.
 * برای ماشین لباس‌شویی فقط شماره دستگاه و برای جاروبرقی فقط طبقه/بلوک ارسال می‌شود.
 */
export async function createOrganizationResource(
  organizationId: number,
  payload: {
    name: string;
    resource_type: string;
    location: string | null;
  }
): Promise<DormResourceDevice> {
  const created = await apiFetch<unknown>(
    `/api/organizations/${organizationId}/resources/`,
    {
      method: "POST",
      body: { ...payload, is_active: true },
    }
  );

  return normalizeDevice(created);
}

/** حذف کامل یک دستگاه از خوابگاه (برای دستگاه از رده خارج‌شده). */
export async function deleteOrganizationResource(
  organizationId: number,
  deviceId: number
): Promise<void> {
  await apiFetch(`/api/organizations/${organizationId}/resources/${deviceId}/`, {
    method: "DELETE",
  });
}

/** سانس‌های یک دستگاه در تاریخ مشخص را می‌خواند. تاریخ به میلادی `YYYY-MM-DD` است. */
export async function fetchDeviceSlotsByDate(
  organizationId: number,
  deviceId: number,
  dateIso: string
): Promise<DeviceSlotItem[]> {
  const data = await apiFetch<{ slots?: DeviceSlotItem[] }>(
    `/api/organizations/${organizationId}/resources/${deviceId}/slots/?date=${encodeURIComponent(dateIso)}`
  );

  return Array.isArray(data?.slots) ? data.slots : [];
}

/** فهرست مسئولین ثبت‌شده‌ی خوابگاه. */
export async function fetchStaffAssignments(
  organizationId: number
): Promise<StaffAssignmentRecord[]> {
  const data = await apiFetch<
    unknown[] | { results?: unknown[]; assignments?: unknown[] }
  >(`/api/organizations/${organizationId}/staff-assignments/`);

  const list = Array.isArray(data)
    ? data
    : (data?.results ?? data?.assignments ?? []);

  return list.map((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;

    return {
      id: toNumber(item.id),
      membership: toNumber(item.membership),
      member_name:
        toText(item.member_name) ?? toText(item.full_name) ?? undefined,
      student_number: toText(item.student_number),
      resource_type: toNumber(item.resource_type) === 2 ? 2 : 1,
      device: item.device != null ? toNumber(item.device) : null,
      device_name: toText(item.device_name) ?? null,
      unit_label:
        toText(item.unit_label) ??
        toText(item.location) ??
        toText(item.floor_number) ??
        null,
      is_active: item.is_active !== false,
    };
  });
}

/**
 * ثبت مسئول جدید.
 * طبق قرارداد فقط `membership`، `resource_type` و `device` فرستاده می‌شود؛
 * واحد جاروبرقی از روی `device.location` در بک‌اند قابل استخراج است.
 */
export async function createStaffAssignment(
  organizationId: number,
  payload: {
    membership: number;
    resource_type: 1 | 2;
    device: number | null;
  }
): Promise<StaffAssignmentRecord> {
  const created = await apiFetch<Record<string, unknown>>(
    `/api/organizations/${organizationId}/staff-assignments/`,
    {
      method: "POST",
      body: payload,
    }
  );

  return {
    id: toNumber(created?.id),
    membership: toNumber(created?.membership) || payload.membership,
    member_name:
      toText(created?.member_name) ?? toText(created?.full_name) ?? undefined,
    student_number: toText(created?.student_number),
    resource_type: payload.resource_type,
    device: created?.device != null ? toNumber(created.device) : payload.device,
    device_name: toText(created?.device_name) ?? null,
    unit_label:
      toText(created?.unit_label) ??
      toText(created?.location) ??
      toText(created?.floor_number) ??
      null,
    is_active: true,
  };
}

/** لغو مسئولیت یک رکورد تخصیص. */
export async function deactivateStaffAssignment(
  organizationId: number,
  assignmentId: number
): Promise<void> {
  await apiFetch(
    `/api/organizations/${organizationId}/staff-assignments/${assignmentId}/deactivate/`,
    {
      method: "POST",
      body: {},
    }
  );
}

/**
 * فهرست اطلاعیه‌های خوابگاه.
 * فیلتر سازمان در سرور اعمال می‌شود و همه‌ی صفحات خوانده می‌شوند.
 */
export async function fetchOrganizationAnnouncements(
  organizationId: number
): Promise<DormAnnouncementItem[]> {
  return apiFetchAll<DormAnnouncementItem>(
    `/api/announcements/?organization=${organizationId}`
  );
}

/** ایجاد اطلاعیه؛ در صورت وجود تصویر، درخواست multipart فرستاده می‌شود. */
export async function createOrganizationAnnouncement(payload: {
  title: string;
  content: string;
  organization: number;
  audience_type: "ALL" | "TARGETED";
  target_location: string | null;
  publish_at: string;
  image?: File | null;
}): Promise<DormAnnouncementItem> {
  let body: FormData | Record<string, unknown>;

  if (payload.image) {
    const formData = new FormData();
    formData.append("title", payload.title);
    formData.append("content", payload.content);
    formData.append("organization", String(payload.organization));
    formData.append("audience_type", payload.audience_type);
    if (payload.audience_type === "TARGETED" && payload.target_location) {
      formData.append("target_location", payload.target_location);
    }
    formData.append("publish_at", payload.publish_at);
    formData.append("image", payload.image);
    body = formData;
  } else {
    body = {
      title: payload.title,
      content: payload.content,
      organization: payload.organization,
      audience_type: payload.audience_type,
      target_location:
        payload.audience_type === "TARGETED" ? payload.target_location : null,
      publish_at: payload.publish_at,
    };
  }

  return apiFetch<DormAnnouncementItem>("/api/announcements/", {
    method: "POST",
    body,
  });
}

/** حذف اطلاعیه. */
export async function deleteOrganizationAnnouncement(
  announcementId: number
): Promise<void> {
  await apiFetch(`/api/announcements/${announcementId}/`, {
    method: "DELETE",
  });
}

/**
 * جاروبرقی متناظر با یک واحد (طبقه/بلوک) را از فهرست دستگاه‌ها پیدا می‌کند.
 * شناسه‌ی این دستگاه هنگام ثبت مسئول جاروبرقی ارسال می‌شود.
 */
export function findVacuumDeviceByLocation(
  devices: DormResourceDevice[],
  location: string
): DormResourceDevice | null {
  const needle = location.trim();
  if (!needle) return null;

  return (
    devices.find(
      (device) =>
        isVacuumDevice(device) &&
        device.is_active &&
        (device.location ?? "").trim() === needle
    ) ?? null
  );
}

/** آیا این دستگاه جاروبرقی است؟ (مقایسه‌ی مقاوم به تغییر حروف) */
export function isVacuumDevice(device: DormResourceDevice): boolean {
  return String(device.resource_type).toLowerCase().includes("vacuum");
}

/** آیا این دستگاه ماشین لباس‌شویی است؟ */
export function isWashingDevice(device: DormResourceDevice): boolean {
  return String(device.resource_type).toLowerCase().includes("wash");
}
