// دسته‌بندی درخواست خرابی طبق قرارداد بک‌اند
export type FaultCategory =
  | "repairs"
  | "facilities"
  | "internet"
  | "other";

// وضعیت‌های مجاز درخواست خرابی طبق قرارداد بک‌اند
export type FaultStatus =
  | "submitted"
  | "approved"
  | "in_progress"
  | "resolved"
  | "rejected"
  | "irrelevant"
  | "cancelled";

// به‌روزرسانی‌های ثبت‌شده روی یک درخواست (یادداشت مسئول/مدیر)
export interface FaultUpdate {
  id: number;
  new_status?: FaultStatus;
  new_status_display?: string;
  comment?: string;
  created_at?: string;
  created_by_name?: string;
}

// درخواست خرابی؛ فیلدهای اختیاری ممکن است بسته به نقش و اندپوینت حاضر نباشند
export interface FaultRequest {
  id: number;
  title: string;
  description: string;
  category: FaultCategory;
  category_display?: string;
  room_number?: string;
  created_at: string;
  status: FaultStatus;
  status_display: string;
  image?: string | null;
  student_name?: string;
  student_number?: string;
  manager_note?: string | null;
  resolved_at?: string | null;
  updates?: FaultUpdate[];
  rating?: number | null;
}
