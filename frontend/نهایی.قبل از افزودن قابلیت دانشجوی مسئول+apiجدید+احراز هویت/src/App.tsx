import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import ReportFaultPage from "./pages/Dashboards/Student/ReportFaultPage";
import NewBookingPage from "./pages/Dashboards/Student/NewBookingPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* یک لینک مشترک برای همه داشبوردها؛ نقش کاربر در DashboardPage بررسی می‌شود. */}
        <Route path="/dashboard" element={<DashboardPage />} />
        {/* [ADD] فرم‌های مستقل دانشجو */}
        <Route path="/dashboard/report-fault" element={<ReportFaultPage />} />
        <Route path="/dashboard/new-booking" element={<NewBookingPage />} />
        <Route path="/" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
