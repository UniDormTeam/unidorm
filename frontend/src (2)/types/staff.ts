/** نقش‌هایی که پنل رسیدگی به درخواست‌های دسته‌ای خود را دارند. */
export type StaffFaultRole = "facilities" | "internet";

/** عملیاتی که مسئول دسته می‌تواند روی یک درخواست انجام دهد. */
export type StaffFaultAction = "in_progress" | "irrelevant";

/**
 * درخواست خرابی در پنل مسئول تأسیسات/اینترنت.
 * چون این مسئولین به چند خوابگاه دسترسی دارند، شناسه و نام خوابگاه
 * همراه هر درخواست نگه داشته می‌شود.
 */
export interface StaffFaultRequest {
  id: number;
  title: string;
  description: string;
  category: "repairs" | "facilities" | "internet" | "other";
  category_display?: string;
  room_number?: string;
  floor?: string;
  block?: string;
  floor_or_block?: string;
  student_name?: string;
  student_number?: string;
  image_url?: string | null;
  created_at: string;
  status:
    | "submitted"
    | "approved"
    | "in_progress"
    | "resolved"
    | "rejected"
    | "irrelevant"
    | "cancelled";
  status_display?: string;
  manager_note?: string | null;
  resolved_at?: string | null;
  organizationId: number;
  organizationName: string;
}

/** خوابگاهی که مسئول دسته به آن دسترسی دارد. */
export interface StaffDormitory {
  id: number;
  name: string;
}
