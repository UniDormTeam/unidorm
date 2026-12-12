import { Navigate } from "react-router-dom";

import StudentDashboard from "./Dashboards/Student/StudentDashboard";
import SupervisorDashboard from "./Dashboards/Supervisor/SupervisorDashboard";
import StaffFaultDashboard from "./Dashboards/Staff/StaffFaultDashboard";
import { getAuthSession } from "../services/authSession";

/**
 * نقطه‌ی ورود یکسان همه‌ی داشبوردها.
 *
 * مسیر `/dashboard` برای همه‌ی نقش‌ها یکی است و همین کامپوننت بر اساس
 * `user.role` نشست ذخیره‌شده مشخص می‌کند کدام داشبورد باز شود؛ بنابراین
 * کاربر با تایپ مستقیم یک داشبورد دیگر به آن دسترسی پیدا نمی‌کند.
 */
export default function DashboardPage() {
  const session = getAuthSession();

  // کاربر وارد نشده است؛ به صفحه ورود هدایت می‌شود.
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  switch (session.user.role) {
    case "student":
      return <StudentDashboard />;

    // نقش «مدیر» همان سرپرست خوابگاه است.
    case "manager":
      return <SupervisorDashboard />;

    // مسئول تأسیسات و مسئول اینترنت پنل مشترک با عملیات متفاوت دارند.
    case "facilities":
      return <StaffFaultDashboard role="facilities" />;

    case "internet":
      return <StaffFaultDashboard role="internet" />;

    default:
      return <Navigate to="/login" replace />;
  }
}
