import { apiFetchAll } from "./http";
import type { Announcement } from "../pages/Dashboards/Student/types";

/**
 * پاسخ خام اطلاعیه را به مدل رابط کاربری تبدیل می‌کند.
 * متن اطلاعیه در بک‌اند `content` است و در فرانت `description` نام دارد؛
 * زمان نمایش هم `publish_at` است (زمان انتشار) و در صورت نبود از `created_at`
 * استفاده می‌شود تا تاریخ هیچ‌وقت خالی نماند.
 */
function normalizeAnnouncement(raw: unknown): Announcement {
  const item = (raw ?? {}) as Record<string, unknown>;

  const publishAt =
    typeof item.publish_at === "string" ? item.publish_at : null;

  const createdAt =
    typeof item.created_at === "string" ? item.created_at : "";

  return {
    id: Number(item.id),
    title:
      typeof item.title === "string" && item.title.trim()
        ? item.title
        : "اطلاعیه",
    description: typeof item.content === "string" ? item.content : "",
    created_at: publishAt ?? createdAt,
    publish_at: publishAt ?? undefined,
    image: typeof item.image === "string" ? item.image : null,
  };
}

/**
 * اطلاعیه‌های قابل مشاهده برای دانشجو در یک خوابگاه را می‌خواند.
 * فیلتر «فعال و منتشرشده و مرتبط با مخاطب» در بک‌اند اعمال می‌شود؛
 * فرانت همه‌ی صفحات را دنبال می‌کند تا صفحه‌بندی سمت کاربر کامل باشد.
 */
export async function fetchStudentAnnouncements(
  organizationId: number
): Promise<Announcement[]> {
  const list = await apiFetchAll<unknown>(
    `/api/announcements/?organization=${organizationId}`
  );

  return list.map(normalizeAnnouncement);
}
