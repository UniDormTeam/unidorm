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
