import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  Building2,
  Clock3,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Search,
  Wifi,
  Wrench,
  X,
} from "lucide-react";

import {
  clearAuthSession,
  getAuthSession,
  getRefreshToken,
} from "../../../services/authSession";
import { logout as logoutRequest } from "../../../services/auth";
import { getErrorMessage } from "../../../services/http";
import {
  fetchStaffRequests,
  resolveStaffDormitories,
  updateStaffRequestStatus,
} from "../../../services/staffFaultService";
import type {
  StaffFaultAction,
  StaffFaultRequest,
  StaffFaultRole,
} from "../../../types/staff";
import "../Supervisor/SupervisorDashboard.css";
import "./StaffFaultDashboard.css";

const STATUS_LABELS: Record<StaffFaultRequest["status"], string> = {
  submitted: "در انتظار بررسی",
  approved: "در انتظار بررسی",
  in_progress: "در حال انجام",
  resolved: "انجام‌شده",
  rejected: "ردشده",
  irrelevant: "نامرتبط",
  cancelled: "لغوشده",
};

type StatusFilter =
  | "all"
  | "open"
  | "in_progress"
  | "resolved"
  | "irrelevant";

const ROLE_META: Record<
  StaffFaultRole,
  {
    title: string;
    subtitle: string;
    actionLabel: string;
    icon: LucideIcon;
    category: "facilities" | "internet";
  }
> = {
  facilities: {
    title: "داشبورد مسئول تأسیسات",
    subtitle: "درخواست‌های تأسیسات خوابگاه‌های تحت پوشش",
    actionLabel: "مسئول تأسیسات",
    icon: Wrench,
    category: "facilities",
  },
  internet: {
    title: "داشبورد مسئول اینترنت",
    subtitle: "درخواست‌های اینترنت خوابگاه‌های تحت پوشش",
    actionLabel: "مسئول اینترنت",
    icon: Wifi,
    category: "internet",
  },
};

/** نمایش ارقام لاتین با شکل فارسی. */
function toFaDigits(value: string): string {
  return value.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

/** تاریخ میلادی ISO را به تاریخ شمسی خوانا تبدیل می‌کند. */
function formatJalaliDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("fa-IR");
}

/** حروف اول نام برای دکمه‌ی پروفایل. */
function getUserInitials(fullName?: string): string {
  if (!fullName) return "م";
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join(" ");
}

/** آیا این وضعیت بسته است و اقدام جدیدی لازم ندارد؟ */
function isClosedStatus(status: StaffFaultRequest["status"]): boolean {
  return (
    status === "resolved" ||
    status === "cancelled" ||
    status === "rejected" ||
    status === "irrelevant"
  );
}

/** برچسب وضعیت؛ اولویت با متن سرور است. */
function statusLabel(request: StaffFaultRequest): string {
  return request.status_display?.trim() || STATUS_LABELS[request.status];
}

/** کلاس رنگ برچسب وضعیت. */
function statusClass(status: StaffFaultRequest["status"]): string {
  if (status === "resolved") return "done";
  if (status === "in_progress") return "progress";
  return "open";
}

/** رنگ و نام خوابگاه از شناسه‌ی فیلتر. */
interface StaffFaultDashboardProps {
  role: StaffFaultRole;
}

/**
 * پنل مشترک مسئول تأسیسات و مسئول اینترنت.
 *
 * - درخواست‌های همه‌ی خوابگاه‌های تحت پوشش مسئول خوانده و ادغام می‌شود.
 * - نام و شناسه خوابگاه هر درخواست نگه داشته می‌شود تا فیلتر و نمایش ممکن باشد.
 * - مسئول تأسیسات «در حال انجام» و «نامرتبط» و مسئول اینترنت فقط
 *   «در حال انجام» را ثبت می‌کند؛ «انجام‌شده» فقط از پنل سرپرست ثبت می‌شود.
 */
export default function StaffFaultDashboard({
  role,
}: StaffFaultDashboardProps) {
  const navigate = useNavigate();
  const meta = ROLE_META[role];

  const session = getAuthSession();
  const dormitories = resolveStaffDormitories(session, role);
  const dormitoryKey = dormitories.map((item) => item.id).join(",");

  const [requests, setRequests] = useState<StaffFaultRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [warningMsg, setWarningMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [dormFilter, setDormFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [selectedRequest, setSelectedRequest] =
    useState<StaffFaultRequest | null>(null);
  const [updatingRequestId, setUpdatingRequestId] = useState<number | null>(
    null
  );

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  /** بارگذاری درخواست‌های همه‌ی خوابگاه‌های این نقش. */
  const loadRequests = useCallback(async () => {
    const currentSession = getAuthSession();
    const currentDormitories = resolveStaffDormitories(currentSession, role);

    if (currentDormitories.length === 0) {
      setRequests([]);
      setErrorMsg("خوابگاهی برای این حساب ثبت نشده است.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMsg("");
    setWarningMsg("");

    try {
      const result = await fetchStaffRequests(
        currentDormitories,
        meta.category
      );

      setRequests(result.items);

      if (result.failures.length > 0) {
        setWarningMsg(
          result.items.length === 0
            ? result.failures[0].message
            : `دریافت درخواست‌های «${result.failures[0].name}» ناموفق بود؛ بقیه خوابگاه‌ها نمایش داده می‌شوند.`
        );
      }

      if (result.failures.length === currentDormitories.length) {
        setErrorMsg(result.failures[0].message);
      }
    } catch (error) {
      setRequests([]);
      setErrorMsg(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [role, meta.category]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests, dormitoryKey]);

  // اگر خوابگاه فیلترشده از فهرست حذف شود، فیلتر به «همه» برمی‌گردد.
  useEffect(() => {
    if (dormFilter === "all") return;
    if (!dormitories.some((item) => String(item.id) === dormFilter)) {
      setDormFilter("all");
    }
  }, [dormFilter, dormitoryKey]);

  const openCount = useMemo(
    () =>
      requests.filter(
        (request) =>
          request.status === "submitted" || request.status === "approved"
      ).length,
    [requests]
  );

  const progressCount = useMemo(
    () =>
      requests.filter((request) => request.status === "in_progress").length,
    [requests]
  );

  const doneCount = useMemo(
    () => requests.filter((request) => request.status === "resolved").length,
    [requests]
  );

  /** اعمال جست‌وجو و فیلتر خوابگاه و وضعیت. */
  const filteredRequests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return requests.filter((request) => {
      if (dormFilter !== "all" && String(request.organizationId) !== dormFilter) {
        return false;
      }

      if (statusFilter === "open") {
        if (!["submitted", "approved"].includes(request.status)) return false;
      } else if (
        statusFilter !== "all" &&
        request.status !== statusFilter
      ) {
        return false;
      }

      if (!query) return true;

      const haystack = `${request.title} ${request.description} ${
        request.room_number ?? ""
      } ${request.student_name ?? ""} ${request.student_number ?? ""} ${
        request.floor_or_block ?? ""
      } ${request.organizationName}`.toLowerCase();

      return haystack.includes(query);
    });
  }, [requests, searchQuery, dormFilter, statusFilter]);

  const activeFilterCount =
    (dormFilter !== "all" ? 1 : 0) + (statusFilter !== "all" ? 1 : 0);

  /** تعداد درخواست هر خوابگاه برای نمایش کنار چیپ. */
  const countByDormitory = useMemo(() => {
    const map = new Map<number, number>();
    requests.forEach((request) => {
      map.set(
        request.organizationId,
        (map.get(request.organizationId) ?? 0) + 1
      );
    });
    return map;
  }, [requests]);

  /** ثبت وضعیت جدید روی درخواست. */
  async function handleUpdateStatus(
    request: StaffFaultRequest,
    status: StaffFaultAction
  ) {
    if (updatingRequestId !== null) return;

    setErrorMsg("");
    setSuccessMsg("");
    setUpdatingRequestId(request.id);

    try {
      const result = await updateStaffRequestStatus(
        request.organizationId,
        request.id,
        status,
        meta.actionLabel
      );

      const nextStatus = result.status ?? status;
      const nextDisplay =
        result.status_display ??
        (nextStatus === "in_progress" ? "در حال انجام" : "نامرتبط");

      setRequests((previous) =>
        previous.map((item) =>
          item.id === request.id && item.organizationId === request.organizationId
            ? { ...item, status: nextStatus, status_display: nextDisplay }
            : item
        )
      );
      setSelectedRequest((current) =>
        current &&
        current.id === request.id &&
        current.organizationId === request.organizationId
          ? { ...current, status: nextStatus, status_display: nextDisplay }
          : current
      );
      setSuccessMsg(
        nextStatus === "irrelevant"
          ? "درخواست به‌عنوان «نامرتبط» ثبت شد؛ سرپرست آن را بررسی می‌کند."
          : "درخواست به وضعیت «در حال انجام» تغییر کرد."
      );
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setUpdatingRequestId(null);
    }
  }

  /** خروج از حساب. */
  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    const refresh = getRefreshToken();
    if (refresh) {
      try {
        await logoutRequest(refresh);
      } catch {
        // خروج محلی حتی با خطای سرور انجام می‌شود.
      }
    }

    clearAuthSession();
    navigate("/login", { replace: true });
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  // این صفحه فقط برای نقش خودش است؛ نقش دیگر با URL مستقیم وارد نمی‌شود.
  if (session.user.role !== role) {
    return <Navigate to="/dashboard" replace />;
  }

  const RoleIcon = meta.icon;

  /** دکمه‌های عملیات یک درخواست. */
  function renderActions(request: StaffFaultRequest) {
    if (isClosedStatus(request.status)) {
      return (
        <span className="sup-row-note">
          {request.status === "resolved"
            ? "توسط سرپرست انجام شد."
            : "بدون اقدام باز"}
        </span>
      );
    }

    const busy = updatingRequestId === request.id;

    return (
      <div className="staff-action-stack">
        {request.status !== "in_progress" && (
          <button
            type="button"
            className="sup-action-btn progress"
            disabled={busy || updatingRequestId !== null}
            onClick={() => void handleUpdateStatus(request, "in_progress")}
          >
            <Clock3 size={15} />
            {busy ? "در حال ثبت..." : "در حال انجام"}
          </button>
        )}

        {role === "facilities" && (
          <button
            type="button"
            className="sup-action-btn irrelevant"
            disabled={busy || updatingRequestId !== null}
            onClick={() => void handleUpdateStatus(request, "irrelevant")}
          >
            <X size={15} />
            {busy ? "در حال ثبت..." : "نامرتبط"}
          </button>
        )}

        {request.status === "in_progress" && role === "internet" && (
          <span className="staff-wait-note">
            در انتظار ثبت «انجام‌شده» توسط سرپرست
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="sup-page staff-page" dir="rtl">
      <header className="sup-header">
        <button
          type="button"
          className="sup-avatar-btn"
          aria-label="پروفایل"
          onClick={() => setIsProfileOpen((value) => !value)}
        >
          {getUserInitials(session.user.full_name)}
        </button>

        <div className="staff-header-text">
          <strong>{session.user.full_name || meta.actionLabel}</strong>
          <span>{session.user.role_display || meta.actionLabel}</span>
        </div>

        {isProfileOpen && (
          <div className="sup-profile-popover">
            <div className="sup-profile-top">
              <div>
                <strong>{session.user.full_name || meta.actionLabel}</strong>
                <span>{session.user.role_display || meta.actionLabel}</span>
              </div>
              <button
                type="button"
                className="sup-close-btn"
                onClick={() => setIsProfileOpen(false)}
                aria-label="بستن پروفایل"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sup-profile-grid">
              <div>
                <span>شماره تماس</span>
                <strong>{session.user.phone_number || "ثبت نشده"}</strong>
              </div>
              <div>
                <span>خوابگاه‌های تحت پوشش</span>
                <strong>{toFaDigits(String(dormitories.length))} خوابگاه</strong>
              </div>
            </div>

            {dormitories.length > 0 && (
              <div className="staff-profile-dorms">
                {dormitories.map((dormitory) => (
                  <span key={dormitory.id}>{dormitory.name}</span>
                ))}
              </div>
            )}

            <button
              type="button"
              className="sup-logout-btn"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut size={16} />
              <span>{isLoggingOut ? "در حال خروج..." : "خروج از حساب"}</span>
            </button>
          </div>
        )}
      </header>

      <main className="sup-main">
        <section className="staff-hero">
          <div className="staff-hero-main">
            <span className="staff-hero-icon">
              <RoleIcon size={24} />
            </span>
            <div>
              <h1>{meta.title}</h1>
              <p>
                {meta.subtitle}
                {dormitories.length > 0
                  ? ` · ${toFaDigits(String(dormitories.length))} خوابگاه`
                  : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="sup-ghost-btn staff-refresh"
            onClick={() => void loadRequests()}
            disabled={isLoading}
          >
            <RefreshCw size={15} />
            <span>{isLoading ? "در حال بروزرسانی..." : "بروزرسانی"}</span>
          </button>
        </section>

        {errorMsg && (
          <div className="sup-alert error" role="alert">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg("")}
              aria-label="بستن"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {warningMsg && (
          <div className="sup-alert error" role="status">
            <span>{warningMsg}</span>
            <button
              type="button"
              onClick={() => setWarningMsg("")}
              aria-label="بستن"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="sup-alert success" role="status">
            <span>{successMsg}</span>
            <button
              type="button"
              onClick={() => setSuccessMsg("")}
              aria-label="بستن"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <section className="staff-stat-grid">
          <div className="staff-stat-card">
            <span>در انتظار بررسی</span>
            <strong>{toFaDigits(String(openCount))}</strong>
          </div>
          <div className="staff-stat-card">
            <span>در حال انجام</span>
            <strong>{toFaDigits(String(progressCount))}</strong>
          </div>
          <div className="staff-stat-card">
            <span>انجام‌شده توسط سرپرست</span>
            <strong>{toFaDigits(String(doneCount))}</strong>
          </div>
        </section>

        <section className="sup-filters-card staff-filters">
          <div className="sup-search-row">
            <div className="sup-search-field">
              <Search size={16} />
              <input
                type="search"
                placeholder="جست‌وجو در عنوان، اتاق، دانشجو یا خوابگاه..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="sup-search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="پاک کردن جست‌وجو"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {activeFilterCount > 0 && (
              <button
                type="button"
                className="sup-chip reset staff-clear-filters"
                onClick={() => {
                  setDormFilter("all");
                  setStatusFilter("all");
                  setSearchQuery("");
                }}
              >
                پاک کردن فیلترها
              </button>
            )}
          </div>

          <div className="sup-filter-chips">
            <div className="sup-chip-group staff-dorm-chips">
              <span className="sup-chip-label">خوابگاه</span>
              <button
                type="button"
                className={`sup-chip ${dormFilter === "all" ? "active" : ""}`}
                onClick={() => setDormFilter("all")}
              >
                همه
              </button>
              {dormitories.map((dormitory) => (
                <button
                  key={dormitory.id}
                  type="button"
                  className={`sup-chip ${
                    dormFilter === String(dormitory.id) ? "active" : ""
                  }`}
                  onClick={() => setDormFilter(String(dormitory.id))}
                >
                  {dormitory.name}
                  <em className="staff-chip-count">
                    {toFaDigits(String(countByDormitory.get(dormitory.id) ?? 0))}
                  </em>
                </button>
              ))}
            </div>

            <div className="sup-chip-group">
              <span className="sup-chip-label">وضعیت</span>
              <button
                type="button"
                className={`sup-chip ${
                  statusFilter === "all" ? "active" : ""
                }`}
                onClick={() => setStatusFilter("all")}
              >
                همه
              </button>
              <button
                type="button"
                className={`sup-chip ${
                  statusFilter === "open" ? "active" : ""
                }`}
                onClick={() => setStatusFilter("open")}
              >
                در انتظار بررسی
              </button>
              <button
                type="button"
                className={`sup-chip ${
                  statusFilter === "in_progress" ? "active" : ""
                }`}
                onClick={() => setStatusFilter("in_progress")}
              >
                در حال انجام
              </button>
              <button
                type="button"
                className={`sup-chip ${
                  statusFilter === "resolved" ? "active" : ""
                }`}
                onClick={() => setStatusFilter("resolved")}
              >
                انجام‌شده
              </button>
              {role === "facilities" && (
                <button
                  type="button"
                  className={`sup-chip ${
                    statusFilter === "irrelevant" ? "active" : ""
                  }`}
                  onClick={() => setStatusFilter("irrelevant")}
                >
                  نامرتبط
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="sup-card staff-list-card">
          <div className="sup-card-head">
            <h2>
              درخواست‌ها
              <span className="sup-count-badge">
                {toFaDigits(String(filteredRequests.length))}
              </span>
            </h2>
            <span className="staff-list-note">
              انجام‌شدن درخواست‌ها فقط توسط سرپرست ثبت می‌شود.
            </span>
          </div>

          {isLoading ? (
            <p className="sup-empty">در حال دریافت درخواست‌ها...</p>
          ) : errorMsg && requests.length === 0 ? (
            <div className="staff-empty">
              <p>دریافت درخواست‌ها ناموفق بود.</p>
              <button
                type="button"
                className="sup-ghost-btn"
                onClick={() => void loadRequests()}
              >
                تلاش مجدد
              </button>
            </div>
          ) : filteredRequests.length === 0 ? (
            <p className="sup-empty">
              {requests.length === 0
                ? "درخواستی برای خوابگاه‌های شما ثبت نشده است."
                : "درخواستی با این فیلترها پیدا نشد."}
            </p>
          ) : (
            <div className="sup-table-wrap">
              <table className="sup-table">
                <thead>
                  <tr>
                    <th>عنوان درخواست</th>
                    <th>خوابگاه</th>
                    <th>محل</th>
                    <th>تاریخ ثبت</th>
                    <th>وضعیت</th>
                    <th>جزئیات</th>
                    <th>اقدام</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map((request) => (
                    <tr key={`${request.organizationId}-${request.id}`}>
                      <td data-label="عنوان درخواست">
                        <strong>{request.title}</strong>
                        {request.student_name && (
                          <span className="sup-cell-sub">
                            {request.student_name}
                          </span>
                        )}
                      </td>
                      <td data-label="خوابگاه">
                        <span className="staff-dorm-cell">
                          <Building2 size={13} />
                          {request.organizationName}
                        </span>
                      </td>
                      <td data-label="محل">
                        {[
                          request.floor_or_block,
                          request.room_number
                            ? `اتاق ${request.room_number}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td data-label="تاریخ ثبت">
                        {formatJalaliDate(request.created_at) || "—"}
                      </td>
                      <td data-label="وضعیت">
                        <span
                          className={`sup-pill ${statusClass(request.status)}`}
                        >
                          {statusLabel(request)}
                        </span>
                      </td>
                      <td data-label="جزئیات">
                        <button
                          type="button"
                          className="sup-link-btn"
                          onClick={() => setSelectedRequest(request)}
                        >
                          مشاهده
                        </button>
                      </td>
                      <td data-label="اقدام" className="sup-actions-cell">
                        {renderActions(request)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {selectedRequest && (
        <div
          className="sup-modal-backdrop"
          role="presentation"
          onClick={() => setSelectedRequest(null)}
        >
          <div
            className="sup-modal"
            role="dialog"
            aria-modal="true"
            aria-label={selectedRequest.title}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sup-modal-head">
              <h2>{selectedRequest.title}</h2>
              <button
                type="button"
                className="sup-close-btn"
                onClick={() => setSelectedRequest(null)}
                aria-label="بستن"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sup-modal-meta">
              <span className="sup-pill">
                {selectedRequest.category_display || "متفرقه"}
              </span>
              <span
                className={`sup-pill ${statusClass(selectedRequest.status)}`}
              >
                {statusLabel(selectedRequest)}
              </span>
              <span className="sup-pill">
                <Building2 size={12} />
                {selectedRequest.organizationName}
              </span>
              {selectedRequest.floor_or_block && (
                <span className="sup-pill">
                  {selectedRequest.floor_or_block}
                </span>
              )}
              {selectedRequest.room_number && (
                <span className="sup-pill">
                  اتاق {selectedRequest.room_number}
                </span>
              )}
            </div>

            <p className="sup-modal-desc">
              {selectedRequest.description || "توضیحی ثبت نشده است."}
            </p>

            <div className="sup-modal-info">
              <div>
                <span>ثبت‌کننده</span>
                <strong>{selectedRequest.student_name || "ثبت نشده"}</strong>
              </div>
              <div>
                <span>شماره دانشجویی</span>
                <strong>{selectedRequest.student_number || "ثبت نشده"}</strong>
              </div>
              <div>
                <span>تاریخ ثبت</span>
                <strong>
                  {formatJalaliDate(selectedRequest.created_at) || "—"}
                </strong>
              </div>
              <div>
                <span>زمان رسیدگی</span>
                <strong>
                  {selectedRequest.resolved_at
                    ? formatJalaliDate(selectedRequest.resolved_at)
                    : "—"}
                </strong>
              </div>
            </div>

            {selectedRequest.manager_note && (
              <div className="staff-manager-note">
                <span>یادداشت سرپرست</span>
                <p>{selectedRequest.manager_note}</p>
              </div>
            )}

            {selectedRequest.image_url && (
              <a
                href={selectedRequest.image_url}
                target="_blank"
                rel="noreferrer"
                className="sup-img-link"
              >
                <ImageIcon size={14} />
                مشاهده تصویر پیوست
              </a>
            )}

            <div className="sup-modal-actions">
              {renderActions(selectedRequest)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
