import { getAuthSession } from "./authSession";
import type {
  DeviceSlotItem,
  DormAnnouncementItem,
  DormResourceDevice,
  DormResourcePolicy,
  OrganizationMemberOption,
  StaffAssignmentRecord,
  SupervisorFaultRequest,
} from "../types/supervisor";

export class SupervisorApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "SupervisorApiError";
    this.status = status;
  }
}

async function parseApiError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message;
    }
    if (data && typeof data === "object") {
      const firstFieldError = Object.values(data)[0];
      if (Array.isArray(firstFieldError) && typeof firstFieldError[0] === "string") {
        return firstFieldError[0];
      }
      if (typeof firstFieldError === "string") {
        return firstFieldError;
      }
    }
  } catch {
    // در صورت غیر JSON بودن بدنه خطا، پیام پیش‌فرض بر اساس کد وضعیت انتخاب می‌شود
  }

  if (response.status === 400) return "اطلاعات ارسالی نامعتبر یا ناقص است.";
  if (response.status === 401) return "نشست کاربری معتبر نیست. لطفاً دوباره وارد شوید.";
  if (response.status === 403) return "شما مجوز لازم برای انجام این عملیات را ندارید.";
  if (response.status === 404) return "مورد درخواستی در سرور یافت نشد.";
  if (response.status === 409) return "تداخل اطلاعات رخ داد.";
  if (response.status >= 500) return "خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کنید.";

  return "در ارتباط با سرور خطایی رخ داد.";
}

function buildAuthHeaders(isJson = true): HeadersInit {
  const token = getAuthSession()?.tokens?.access;
  const headers: Record<string, string> = {};
  if (isJson) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchOrganizationRequests(
  organizationId: number
): Promise<SupervisorFaultRequest[]> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/maintenance-requests/?ordering=-created_at`,
      {
        method: "GET",
        headers: buildAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    const list = Array.isArray(data) ? data : (data?.results ?? []);

    return list.map((item: Record<string, unknown>) => ({
      id: Number(item.id),
      title: String(item.title ?? "درخواست بدون عنوان"),
      description: typeof item.description === "string" ? item.description : "",
      category: (item.category as SupervisorFaultRequest["category"]) ?? "other",
      category_display:
        typeof item.category_display === "string" ? item.category_display : undefined,
      room_number: typeof item.room_number === "string" ? item.room_number : undefined,
      floor_or_block:
        typeof item.floor === "string"
          ? item.floor
          : typeof item.block === "string"
            ? item.block
            : undefined,
      student_name:
        typeof item.student_name === "string"
          ? item.student_name
          : typeof item.reporter_name === "string"
            ? item.reporter_name
            : undefined,
      student_number:
        typeof item.student_number === "string" ? item.student_number : undefined,
      image_url:
        typeof item.image === "string"
          ? item.image
          : typeof item.image_url === "string"
            ? item.image_url
            : null,
      created_at: String(item.created_at ?? ""),
      status: (item.status as SupervisorFaultRequest["status"]) ?? "submitted",
      status_display:
        typeof item.status_display === "string" ? item.status_display : undefined,
    }));
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("امکان دریافت فهرست درخواست‌ها از سرور وجود ندارد.");
  }
}

export async function resolveOrganizationRequest(
  organizationId: number,
  requestId: number
): Promise<SupervisorFaultRequest> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/maintenance-requests/${requestId}/`,
      {
        method: "PATCH",
        headers: buildAuthHeaders(),
        body: JSON.stringify({ status: "resolved" }),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const updated = await response.json();
    return {
      ...updated,
      id: Number(updated?.id ?? requestId),
      status: "resolved",
      status_display: updated?.status_display || "انجام‌شده",
    };
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("ثبت وضعیت انجام‌شده در سرور با خطا مواجه شد.");
  }
}

export async function fetchOrganizationStudentMembers(
  organizationId: number
): Promise<OrganizationMemberOption[]> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/members/?role=student`,
      {
        method: "GET",
        headers: buildAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    const list = Array.isArray(data) ? data : (data?.results ?? []);

    return list.map((m: Record<string, unknown>) => ({
      id: Number(m.id),
      user_id: m.user_id != null ? Number(m.user_id) : undefined,
      full_name: String(
        m.full_name ??
          ([m.first_name, m.last_name].filter(Boolean).join(" ") || m.username || "دانشجو")
      ),
      student_number:
        typeof m.student_number === "string"
          ? m.student_number
          : typeof m.username === "string"
            ? m.username
            : undefined,
      membership_role: typeof m.membership_role === "string" ? m.membership_role : "student",
      room_number: typeof m.room_number === "string" ? m.room_number : undefined,
      building: m.building != null ? String(m.building) : undefined,
      floor: m.floor != null ? String(m.floor) : undefined,
    }));
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("دریافت لیست دانشجویان سازمان ناموفق بود.");
  }
}

export async function fetchOrganizationResources(organizationId: number): Promise<{
  devices: DormResourceDevice[];
  policies: DormResourcePolicy[];
}> {
  try {
    const response = await fetch(`/api/organizations/${organizationId}/resources/`, {
      method: "GET",
      headers: buildAuthHeaders(),
    });

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    return {
      devices: Array.isArray(data?.devices) ? data.devices : [],
      policies: Array.isArray(data?.policies) ? data.policies : [],
    };
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("دریافت فهرست تجهیزات از سرور با خطا مواجه شد.");
  }
}

export async function fetchDeviceSlotsByDate(
  organizationId: number,
  deviceId: number,
  dateIso: string
): Promise<DeviceSlotItem[]> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/resources/${deviceId}/slots/?date=${encodeURIComponent(dateIso)}`,
      {
        method: "GET",
        headers: buildAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    return Array.isArray(data?.slots) ? data.slots : [];
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("دریافت سانس‌های تجهیز ناموفق بود.");
  }
}

export async function fetchStaffAssignments(
  organizationId: number
): Promise<StaffAssignmentRecord[]> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/staff-assignments/`,
      {
        method: "GET",
        headers: buildAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    const list = Array.isArray(data) ? data : (data?.results ?? data?.assignments ?? []);

    return list.map((item: Record<string, unknown>) => ({
      id: Number(item.id),
      membership: Number(item.membership),
      member_name:
        typeof item.member_name === "string"
          ? item.member_name
          : typeof item.full_name === "string"
            ? item.full_name
            : undefined,
      student_number:
        typeof item.student_number === "string" ? item.student_number : undefined,
      resource_type: Number(item.resource_type) === 2 ? 2 : 1,
      device: item.device != null ? Number(item.device) : null,
      device_name: typeof item.device_name === "string" ? item.device_name : null,
      unit_label:
        typeof item.unit_label === "string"
          ? item.unit_label
          : typeof item.location === "string"
            ? item.location
            : null,
      is_active: item.is_active !== false,
    }));
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("دریافت لیست مسئولین ناموفق بود.");
  }
}

export async function createStaffAssignment(
  organizationId: number,
  payload: {
    membership: number;
    resource_type: 1 | 2;
    device: number | null;
    block_number?: string | null;
    floor_number?: string | null;
  }
): Promise<StaffAssignmentRecord> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/staff-assignments/`,
      {
        method: "POST",
        headers: buildAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const created = await response.json();
    return {
      id: Number(created?.id ?? Date.now()),
      membership: Number(created?.membership ?? payload.membership),
      member_name:
        typeof created?.member_name === "string"
          ? created.member_name
          : typeof created?.full_name === "string"
            ? created.full_name
            : undefined,
      student_number:
        typeof created?.student_number === "string" ? created.student_number : undefined,
      resource_type: payload.resource_type,
      device: created?.device != null ? Number(created.device) : payload.device,
      device_name: typeof created?.device_name === "string" ? created.device_name : null,
      unit_label:
        payload.block_number
          ? `بلوک ${payload.block_number}`
          : payload.floor_number
            ? `طبقه ${payload.floor_number}`
            : null,
      is_active: true,
    };
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("ثبت مسئول جدید در سرور ناموفق بود.");
  }
}

export async function deactivateStaffAssignment(
  organizationId: number,
  assignmentId: number
): Promise<void> {
  try {
    const response = await fetch(
      `/api/organizations/${organizationId}/staff-assignments/${assignmentId}/deactivate/`,
      {
        method: "POST",
        headers: buildAuthHeaders(),
        body: JSON.stringify({}),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("لغو مسئولیت با خطا مواجه شد.");
  }
}

export async function fetchOrganizationAnnouncements(
  organizationId: number
): Promise<DormAnnouncementItem[]> {
  try {
    const response = await fetch(
      `/api/announcements/?organization=${organizationId}`,
      {
        method: "GET",
        headers: buildAuthHeaders(),
      }
    );

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    const data = await response.json();
    return Array.isArray(data) ? data : (data?.results ?? []);
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("دریافت فهرست اطلاعیه‌ها با خطا مواجه شد.");
  }
}

export async function createOrganizationAnnouncement(payload: {
  title: string;
  content: string;
  organization: number;
  audience_type: "ALL" | "TARGETED";
  target_location: string | null;
  publish_at: string;
  image?: File | null;
}): Promise<DormAnnouncementItem> {
  try {
    let response: Response;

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

      response = await fetch(`/api/announcements/`, {
        method: "POST",
        headers: buildAuthHeaders(false),
        body: formData,
      });
    } else {
      response = await fetch(`/api/announcements/`, {
        method: "POST",
        headers: buildAuthHeaders(true),
        body: JSON.stringify({
          title: payload.title,
          content: payload.content,
          organization: payload.organization,
          audience_type: payload.audience_type,
          target_location:
            payload.audience_type === "TARGETED" ? payload.target_location : null,
          publish_at: payload.publish_at,
        }),
      });
    }

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }

    return await response.json();
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("ثبت اطلاعیه جدید در سرور با خطا مواجه شد.");
  }
}

export async function deleteOrganizationAnnouncement(
  announcementId: number
): Promise<void> {
  try {
    const response = await fetch(`/api/announcements/${announcementId}/`, {
      method: "DELETE",
      headers: buildAuthHeaders(),
    });

    if (!response.ok) {
      throw new SupervisorApiError(await parseApiError(response), response.status);
    }
  } catch (error) {
    if (error instanceof SupervisorApiError) throw error;
    throw new SupervisorApiError("حذف اطلاعیه با خطا مواجه شد.");
  }
}