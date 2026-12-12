/** دسته‌های خرابی طبق قرارداد بک‌اند. */
export type SupervisorRequestCategory =
  | "repairs"
  | "facilities"
  | "internet"
  | "other";

/** وضعیت‌های خرابی طبق قرارداد بک‌اند. */
export type SupervisorRequestStatus =
  | "submitted"
  | "approved"
  | "in_progress"
  | "resolved"
  | "rejected"
  | "irrelevant"
  | "cancelled";

/** وضعیت‌هایی که سرپرست می‌تواند از پنل ثبت کند. */
export type SupervisorActionableStatus = "in_progress" | "resolved";

export interface SupervisorFaultRequest {
  id: number;
  title: string;
  description?: string;
  category: SupervisorRequestCategory;
  category_display?: string;
  room_number?: string;
  /** طبقه‌ای که بک‌اند برگردانده است. */
  floor?: string;
  /** بلوک/ساختمان؛ برای خوابگاه‌های بلوکی. */
  block?: string;
  /** برچسب آماده‌ی محل برای نمایش در فهرست. */
  floor_or_block?: string;
  student_name?: string;
  student_number?: string;
  image_url?: string | null;
  created_at: string;
  status: SupervisorRequestStatus;
  status_display?: string;
  manager_note?: string | null;
  resolved_at?: string | null;
}

export interface OrganizationMemberOption {
  id: number;
  user_id?: number;
  full_name: string;
  student_number?: string;
  membership_role?: string;
  room_number?: string;
  building?: string;
  floor?: string;
}

export interface DormResourceDevice {
  id: number;
  name: string;
  resource_type: "Washing Machine" | "Vacuum Cleaner" | string;
  location: string | null;
  is_active: boolean;
}

export interface DormResourcePolicy {
  resource_type: string;
  slot_duration_minutes: number;
  gap_minutes: number;
  max_daily_reservations: number;
  daily_start_time: string;
  daily_end_time: string;
  cancellation_deadline_hours: number;
  booking_open_day?: number;
  booking_open_time?: string;
}

export interface DeviceSlotItem {
  id: number;
  start_datetime: string;
  end_datetime: string;
  is_available: boolean;
}

export interface StaffAssignmentRecord {
  id: number;
  membership: number;
  member_name?: string;
  student_number?: string;
  resource_type: 1 | 2;
  device: number | null;
  device_name?: string | null;
  unit_label?: string | null;
  is_active?: boolean;
}

export interface DormAnnouncementItem {
  id: number;
  title: string;
  content: string;
  image: string | null;
  organization: number;
  author?: {
    id: number;
    display_name: string;
  };
  audience_type: "ALL" | "TARGETED";
  target_location: string | null;
  publish_at: string;
  is_active?: boolean;
  created_at: string;
  updated_at: string;
}
