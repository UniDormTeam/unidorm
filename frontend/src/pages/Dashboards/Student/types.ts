export type DashboardTab =
  | "home"
  | "requests"
  | "bookings"
  | "announcements";

// اطلاعیه‌ی دریافتی از بک‌اند (متن محتوا در description نگاشت می‌شود)
export interface Announcement {
  id: number;
  title: string;
  description: string;
  created_at: string;
  is_important?: boolean;
  image?: string | null;
  publish_at?: string;
}

// نوع خدمت؛ مقدار خام بک‌اند در resource_type نگه داشته می‌شود
export type ServiceType =
  | "washing_machine"
  | "vacuum_cleaner";

// وضعیت رزرو دقیقاً مطابق قرارداد بک‌اند است؛ «تأیید» وجود ندارد
export type BookingStatus =
  | "reserved"
  | "cancelled"
  | "completed";

export interface ServiceBooking {
  id: number;
  service_type: ServiceType;
  service_title: string;
  device_label: string;
  date_display: string;
  time_slot: string;
  status: BookingStatus;
  status_display: string;
  /** زمان شروع سانس برای بررسی مهلت لغو و رزروهای پیش‌رو */
  start_datetime?: string;
  end_datetime?: string;
}

// دستگاه قابل رزرو که از بک‌اند می‌آید
export interface BookingDevice {
  id: number;
  name: string;
  resource_type: string;
  location: string | null;
  is_active: boolean;
}

// سیاست رزرو هر نوع دستگاه که از بک‌اند می‌آید
export interface BookingPolicy {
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

// یک سانس قابل رزرو در یک روز مشخص
export interface DeviceSlot {
  id: number;
  start_datetime: string;
  end_datetime: string;
  is_available: boolean;
}

// نوع وسیله‌ای که دانشجو مسئول آن است
export type ResponsibilityKind = "washing_machine" | "vacuum_cleaner";

// مسئولیتی که بک‌اند به دانشجو سپرده است
// (بر اساس تخصیص مسئول در staff-assignments یا special_assignments)
export interface StudentResponsibility {
  id: number;
  kind: ResponsibilityKind;
  /** عدد نوع دستگاه در قرارداد: ۱ لباس‌شویی، ۲ جاروبرقی */
  resource_type: 1 | 2;
  title: string;
  device_id: number | null;
  device_name: string | null;
  /** طبقه یا بلوک جاروبرقی */
  unit_label: string | null;
  is_active: boolean;
}

// وضعیت رزرو در پنل مسئول؛ تأیید وجود ندارد
export type StaffReservationStatus = "reserved" | "cancelled" | "completed";

// یک رزرو در پنل مسئول (رزروهای حوزه مسئولیت)
export interface StaffReservation {
  id: number;
  student_name: string;
  student_number: string;
  device_name: string;
  unit_label: string | null;
  start_datetime: string;
  end_datetime: string;
  status: StaffReservationStatus;
  status_display: string | null;
  /** چه کسی رزرو را لغو کرده است */
  cancelled_by: "student" | "staff" | null;
  /** نظر نهایی بک‌اند درباره مجاز بودن لغو (اختیاری) */
  can_cancel?: boolean;
}
