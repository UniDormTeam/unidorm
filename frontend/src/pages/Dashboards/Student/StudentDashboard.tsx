import { useCallback, useEffect, useRef, useState } from "react";
import type { TouchEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import {
  UserRound,
  CalendarDays,
  Wrench,
  WashingMachine,
  Wind,
  Megaphone,
  Home,
  ChevronLeft,
  ChevronRight,
  X,
  LogOut,
} from "lucide-react";

import "./StudentDashboard.css";

import type {
  Announcement,
  DashboardTab,
  ServiceBooking,
  StudentResponsibility,
} from "./types";

import type { FaultRequest } from "../../../types/maintenance";

import {
  clearAuthSession,
  getAuthSession,
  getDefaultOrganization,
  getRefreshToken,
} from "../../../services/authSession";
import { logout as logoutRequest } from "../../../services/auth";
import {
  canCancelFault,
  cancelMaintenanceRequest,
  fetchMyMaintenanceRequests,
} from "../../../services/maintenanceService";
import { fetchStudentAnnouncements } from "../../../services/announcementService";
import {
  canCancelReservation,
  cancelReservation,
  fetchMyReservations,
  isUpcoming,
} from "../../../services/reservationService";
import { getErrorMessage } from "../../../services/http";
import { fetchMyResponsibilities } from "../../../services/responsibilityService";

/**
 * تاریخ نمایش اطلاعیه را به تقویم فارسی تبدیل می‌کند.
 * اگر تاریخ نامعتبر یا خالی باشد `null` برمی‌گرداند تا خط تاریخ رندر نشود.
 */
function getAnnouncementDate(announcement: Announcement): string | null {
  if (!announcement.created_at) return null;

  const date = new Date(announcement.created_at);

  if (Number.isNaN(date.getTime())) return null;

  return date.toLocaleDateString("fa-IR");
}

/** برچسب وضعیت رزرو؛ متن از بک‌اند می‌آید و در نبودش وضعیت خام نمایش داده می‌شود. */
function BookingStatusLabel({ booking }: { booking: ServiceBooking }) {
  return <span className="status-label">{booking.status_display}</span>;
}

/**
 * کارت یک رزرو.
 * دکمه‌ی لغو فقط وقتی نمایش داده می‌شود که رزرو فعال و در آینده باشد؛
 * مهلت دقیق لغو (دو ساعت قبل از سانس) را بک‌اند اعمال می‌کند و پیام خطایش
 * در بنر بالای داشبورد دیده می‌شود.
 */
function BookingCard({
  booking,
  onRequestCancel,
  isCancelling,
}: {
  booking: ServiceBooking;
  onRequestCancel: (booking: ServiceBooking) => void;
  isCancelling: boolean;
}) {
  const isWashingMachine = booking.service_type === "washing_machine";

  const canCancel = canCancelReservation(booking);

  return (
    <div className="booking-card">
      <div className="item-icon">
        {isWashingMachine ? <WashingMachine size={25} /> : <Wind size={25} />}
      </div>

      <div className="booking-info">
        <h3>{booking.service_title}</h3>
        <p>{booking.date_display}</p>
        <p>{booking.time_slot}</p>
      </div>

      <div className="booking-time">
        <BookingStatusLabel booking={booking} />
        {canCancel && (
          <button
            type="button"
            className="item-cancel-button"
            disabled={isCancelling}
            onClick={() => onRequestCancel(booking)}
          >
            {isCancelling ? "در حال لغو..." : "لغو"}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * کارت یک درخواست خرابی.
 * لغو فقط برای درخواست‌های رسیدگی‌نشده (submitted/approved) فعال است؛
 * درخواست‌های در حال انجام، انجام‌شده، نامرتبط و لغوشده دکمه لغو ندارند.
 */
function FaultCard({
  fault,
  onRequestCancel,
  isCancelling,
}: {
  fault: FaultRequest;
  onRequestCancel: (fault: FaultRequest) => void;
  isCancelling: boolean;
}) {
  const canCancel = canCancelFault(fault);

  return (
    <div className="fault-card">
      <div className="fault-info">
        <h3>{fault.title}</h3>
        <p>{new Date(fault.created_at).toLocaleDateString("fa-IR")}</p>
      </div>

      <div className="fault-card-actions">
        <span className="status-label">{fault.status_display}</span>

        {canCancel && (
          <button
            type="button"
            className="item-cancel-button"
            disabled={isCancelling}
            onClick={() => onRequestCancel(fault)}
          >
            {isCancelling ? "در حال لغو..." : "لغو"}
          </button>
        )}
      </div>
    </div>
  );
}

/** مدال تأیید لغو درخواست خرابی؛ تا زمان پاسخ سرور دکمه‌ها غیرفعال می‌مانند. */
function CancelFaultConfirmModal({
  fault,
  isSubmitting,
  onConfirm,
  onClose,
}: {
  fault: FaultRequest;
  isSubmitting: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="confirm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-fault-modal-title"
    >
      <div className="confirm-modal-card">
        <div className="confirm-modal-header">
          <h3 id="cancel-fault-modal-title">لغو درخواست خرابی</h3>
          <button
            type="button"
            className="profile-close-button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="بستن پنجره تأیید"
          >
            <X size={18} />
          </button>
        </div>

        <p className="confirm-modal-text">
          آیا مطمئن هستید که می‌خواهید درخواست «{fault.title}» را لغو کنید؟
        </p>

        <div className="confirm-modal-actions">
          <button
            type="button"
            className="confirm-danger-button"
            disabled={isSubmitting}
            onClick={onConfirm}
          >
            {isSubmitting ? "در حال لغو..." : "بله، لغو شود"}
          </button>

          <button
            type="button"
            className="confirm-secondary-button"
            disabled={isSubmitting}
            onClick={onClose}
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}

/** مدال تأیید لغو رزرو؛ لغو واقعی با اندپوینت بک‌اند انجام می‌شود. */
function CancelBookingConfirmModal({
  booking,
  isSubmitting,
  onConfirm,
  onClose,
}: {
  booking: ServiceBooking;
  isSubmitting: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div
      className="confirm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-modal-title"
    >
      <div className="confirm-modal-card">
        <div className="confirm-modal-header">
          <h3 id="cancel-booking-modal-title">لغو رزرو</h3>
          <button
            type="button"
            className="profile-close-button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="بستن پنجره تأیید"
          >
            <X size={18} />
          </button>
        </div>

        <p className="confirm-modal-text">
          آیا مطمئن هستید که می‌خواهید رزرو «{booking.service_title}» در بازه «
          {booking.time_slot}» را لغو کنید؟
        </p>

        <div className="confirm-modal-actions">
          <button
            type="button"
            className="confirm-danger-button"
            disabled={isSubmitting}
            onClick={onConfirm}
          >
            {isSubmitting ? "در حال لغو..." : "بله، لغو شود"}
          </button>

          <button
            type="button"
            className="confirm-secondary-button"
            disabled={isSubmitting}
            onClick={onClose}
          >
            انصراف
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * اسلایدشوی اطلاعیه‌های صفحه خانه.
 * - روی دسکتاپ دکمه‌های قبلی/بعدی در دو طرف کارت هستند (ظاهر قبلی).
 * - روی موبایل همان دکمه‌ها با CSS به ردیف پایین و کنار نقطه‌ها منتقل می‌شوند
 *   تا روی متن اطلاعیه نیفتند.
 * - کشیدن انگشت روی کارت (سوایپ) هم اطلاعیه را عوض می‌کند.
 */
function AnnouncementSlider({
  announcements,
}: {
  announcements: Announcement[];
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  // اگر لیست پس از بارگذاری کوتاه‌تر شد، ایندکس از محدوده بیرون نزند.
  useEffect(() => {
    setCurrentIndex((current) =>
      current > announcements.length - 1 ? 0 : current
    );
  }, [announcements.length]);

  const announcement = announcements[currentIndex];

  function showPrevious() {
    if (announcements.length === 0) return;

    setCurrentIndex((current) =>
      current === 0 ? announcements.length - 1 : current - 1
    );
  }

  function showNext() {
    if (announcements.length === 0) return;

    setCurrentIndex((current) =>
      current === announcements.length - 1 ? 0 : current + 1
    );
  }

  /** شروع لمس را ثبت می‌کند تا در پایان لمس جهت حرکت مشخص شود. */
  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  /** پایان لمس: جابه‌جایی افقی بیشتر از ۴۰ پیکسل، اطلاعیه را عوض می‌کند. */
  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    const startX = touchStartX.current;
    touchStartX.current = null;

    if (startX === null) return;

    const endX = event.changedTouches[0]?.clientX ?? startX;
    const delta = endX - startX;

    if (Math.abs(delta) < 40) return;

    // در چیدمان راست‌به‌چپ، کشیدن به راست یعنی اطلاعیه قبلی.
    if (delta > 0) {
      showPrevious();
    } else {
      showNext();
    }
  }

  if (!announcement) {
    return (
      <section className="announcement-card">
        <div className="announcement-content">
          <span className="section-eyebrow">اطلاعیه‌های خوابگاه</span>
          <h2>اطلاعیه‌ای برای نمایش وجود ندارد</h2>
          <p>اطلاعیه‌های جدید خوابگاه در این بخش نمایش داده می‌شوند.</p>
        </div>
      </section>
    );
  }

  const announcementDate = getAnnouncementDate(announcement);

  return (
    <section
      className="announcement-card"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="announcement-content">
        <span className="section-eyebrow">اطلاعیه‌های خوابگاه</span>

        <h2>{announcement.title}</h2>

        <p>{announcement.description}</p>

        {announcementDate && (
          <span className="announcement-date">
            تاریخ انتشار: {announcementDate}
          </span>
        )}
      </div>

      {announcements.length > 1 && (
        <>
          <button
            type="button"
            className="slider-button slider-next"
            onClick={showNext}
            aria-label="اطلاعیه بعدی"
          >
            بعدی
          </button>

          <div className="slider-dots">
            {announcements.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`slider-dot ${
                  index === currentIndex ? "active" : ""
                }`}
                onClick={() => setCurrentIndex(index)}
                aria-label={`رفتن به اطلاعیه ${index + 1}`}
                aria-current={index === currentIndex ? "true" : undefined}
              />
            ))}
          </div>

          <button
            type="button"
            className="slider-button slider-previous"
            onClick={showPrevious}
            aria-label="اطلاعیه قبلی"
          >
            قبلی
          </button>
        </>
      )}
    </section>
  );
}

/**
 * فهرست صفحه‌بندی‌شده‌ی اطلاعیه‌ها (هفت مورد در هر صفحه).
 * اطلاعیه‌ها کامل از بک‌اند خوانده شده‌اند و صفحه‌بندی فقط نمایشی است.
 */
function AnnouncementsList({
  announcements,
  isLoading,
}: {
  announcements: Announcement[];
  isLoading: boolean;
}) {
  const [currentPage, setCurrentPage] = useState(1);

  const itemsPerPage = 7;
  const totalPages = Math.max(
    1,
    Math.ceil(announcements.length / itemsPerPage)
  );

  // با تغییر تعداد اطلاعیه‌ها، شماره صفحه در محدوده‌ی مجاز نگه داشته می‌شود.
  useEffect(() => {
    setCurrentPage((page) => Math.min(page, totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * itemsPerPage;

  const visibleAnnouncements = announcements.slice(
    startIndex,
    startIndex + itemsPerPage
  );

  function goToPreviousPage() {
    setCurrentPage((page) => Math.max(1, page - 1));
  }

  function goToNextPage() {
    setCurrentPage((page) => Math.min(totalPages, page + 1));
  }

  return (
    <section className="announcements-page">
      <div className="section-header">
        <h2>اطلاعیه‌های خوابگاه</h2>

        <span className="announcements-count">
          {announcements.length} اطلاعیه
        </span>
      </div>

      {isLoading ? (
        <div className="empty-state">در حال دریافت اطلاعیه‌ها...</div>
      ) : visibleAnnouncements.length > 0 ? (
        <div className="announcements-list">
          {visibleAnnouncements.map((announcement) => {
            const date = getAnnouncementDate(announcement);

            return (
              <article
                className="announcement-list-card"
                key={announcement.id}
              >
                <div className="announcement-list-icon">
                  <Megaphone size={20} />
                </div>

                <div className="announcement-list-content">
                  <h3>{announcement.title}</h3>

                  {date && (
                    <span className="announcement-date">{date}</span>
                  )}

                  <p>{announcement.description}</p>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">هنوز اطلاعیه‌ای ثبت نشده است.</div>
      )}

      {totalPages > 1 && (
        <div className="pagination">
          <button
            type="button"
            onClick={goToPreviousPage}
            disabled={currentPage === 1}
            aria-label="صفحه قبلی"
          >
            <ChevronRight size={18} />
          </button>

          {Array.from(
            { length: totalPages },
            (_, index) => index + 1
          ).map((page) => (
            <button
              type="button"
              key={page}
              className={currentPage === page ? "active" : ""}
              onClick={() => setCurrentPage(page)}
              aria-current={currentPage === page ? "page" : undefined}
            >
              {page}
            </button>
          ))}

          <button
            type="button"
            onClick={goToNextPage}
            disabled={currentPage === totalPages}
            aria-label="صفحه بعدی"
          >
            <ChevronLeft size={18} />
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * پنل پروفایل دانشجو.
 * اطلاعات از نشست ذخیره‌شده خوانده می‌شود و دکمه‌ی خروج، نشست سرور را
 * بلک‌لیست و نشست محلی را پاک می‌کند و به صفحه ورود برمی‌گردد.
 */
function ProfilePanel({
  onClose,
  onLogout,
  isLoggingOut,
}: {
  onClose: () => void;
  onLogout: () => void;
  isLoggingOut: boolean;
}) {
  const session = getAuthSession();
  const user = session?.user;

  const profile = user?.profile;

  const studentProfile =
    profile && "student_number" in profile ? profile : null;

  return (
    <div className="profile-panel">
      <div className="profile-panel-header">
        <div className="profile-avatar">
          <UserRound size={22} />
        </div>

        <div className="profile-name">
          <strong>{user?.full_name || "کاربر"}</strong>
          <span>{user?.role_display || ""}</span>
        </div>

        <button
          type="button"
          className="profile-close-button"
          onClick={onClose}
          aria-label="بستن پروفایل"
        >
          <X size={18} />
        </button>
      </div>

      <div className="profile-details">
        <div>
          <span>شماره دانشجویی</span>
          <strong>{studentProfile?.student_number || "ثبت نشده"}</strong>
        </div>

        <div>
          <span>شماره تماس</span>
          <strong>{user?.phone_number || "ثبت نشده"}</strong>
        </div>

        <div>
          <span>خوابگاه</span>
          <strong>{studentProfile?.dormitory_name || "ثبت نشده"}</strong>
        </div>

        <div>
          <span>ساختمان</span>
          <strong>{studentProfile?.building || "ثبت نشده"}</strong>
        </div>

        <div>
          <span>شماره اتاق</span>
          <strong>{studentProfile?.room_number || "ثبت نشده"}</strong>
        </div>

        <div>
          <span>ایمیل</span>
          <strong>{user?.email || "ثبت نشده"}</strong>
        </div>
      </div>

      <button
        type="button"
        className="logout-button"
        onClick={onLogout}
        disabled={isLoggingOut}
      >
        <LogOut size={17} />
        <span>{isLoggingOut ? "در حال خروج..." : "خروج از حساب"}</span>
      </button>
    </div>
  );
}

/** نوار ناوبری پایین صفحه؛ فقط تب فعال را مشخص می‌کند. */
function BottomNav({
  activeTab,
  onChange,
}: {
  activeTab: DashboardTab;
  onChange: (tab: DashboardTab) => void;
}) {
  const items = [
    { id: "home" as const, label: "خانه", icon: Home },
    { id: "requests" as const, label: "درخواست‌ها", icon: Wrench },
    { id: "bookings" as const, label: "رزروها", icon: CalendarDays },
    { id: "announcements" as const, label: "اطلاعیه‌ها", icon: Megaphone },
  ];

  return (
    <nav className="bottom-nav">
      {items.map((item) => {
        const Icon = item.icon;

        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? "active" : ""}`}
            onClick={() => onChange(item.id)}
            aria-current={activeTab === item.id ? "page" : undefined}
          >
            <Icon size={21} strokeWidth={1.7} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/**
 * صفحه داشبورد دانشجو.
 *
 * جریان داده:
 * ۱. با باز شدن صفحه، اطلاعات نشست بررسی می‌شود؛ بدون نشست به صفحه ورود می‌رود.
 * ۲. درخواست‌های خرابی، رزروها و اطلاعیه‌ها هم‌زمان از بک‌اند خوانده می‌شوند.
 * ۳. لغو خرابی و لغو رزرو با اندپوینت واقعی انجام و لیست از سرور تازه‌سازی می‌شود.
 * ۴. هر خطای شبکه/سرور در بنر بالای محتوا با پیام فارسی نمایش داده می‌شود.
 */
function StudentDashboard() {
  const [activeTab, setActiveTab] = useState<DashboardTab>("home");

  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const [faultRequests, setFaultRequests] = useState<FaultRequest[]>([]);

  const [bookings, setBookings] = useState<ServiceBooking[]>([]);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // مسئولیت‌های دانشجو (مسئول لباس‌شویی/جاروبرقی)؛ خالی یعنی بخش نمایش داده نمی‌شود.
  const [responsibilities, setResponsibilities] = useState<
    StudentResponsibility[]
  >([]);

  const [isLoading, setIsLoading] = useState(true);

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [faultToCancel, setFaultToCancel] = useState<FaultRequest | null>(
    null
  );

  const [bookingToCancel, setBookingToCancel] =
    useState<ServiceBooking | null>(null);

  const [cancellingFaultId, setCancellingFaultId] = useState<
    string | number | null
  >(null);

  const [cancellingBookingId, setCancellingBookingId] = useState<
    string | number | null
  >(null);

  const [actionError, setActionError] = useState("");

  const navigate = useNavigate();

  // خواندن یک‌باره‌ی نشست در هر رندر؛ نشست منبع اطلاعات هدر و پروفایل است.
  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const user = session?.user;

  const profile = user?.profile;

  const studentProfile =
    profile && "student_number" in profile ? profile : null;

  const organizationId = organization?.organization_id;

  /** دریافت درخواست‌های خرابی از بک‌اند و جایگزینی لیست. */
  const loadFaults = useCallback(async () => {
    const list = await fetchMyMaintenanceRequests();
    setFaultRequests(list);
  }, []);

  /** دریافت رزروهای شخصی از بک‌اند و جایگزینی لیست. */
  const loadBookings = useCallback(async () => {
    const list = await fetchMyReservations();
    setBookings(list);
  }, []);

  /**
   * بارگذاری کامل داشبورد.
   * از `allSettled` استفاده می‌شود تا خطای یک بخش مانع نمایش بقیه نشود و
   * خطاها با پیام فارسی در بنر نمایش داده شوند.
   */
  const loadDashboard = useCallback(async () => {
    if (!organizationId) {
      setIsLoading(false);
      setActionError("برای حساب شما سازمانی ثبت نشده است.");
      return;
    }

    setIsLoading(true);

    const results = await Promise.allSettled([
      fetchMyMaintenanceRequests(),
      fetchMyReservations(),
      fetchStudentAnnouncements(organizationId),
      fetchMyResponsibilities(organizationId),
    ]);

    const [faultsResult, bookingsResult, announcementsResult, respResult] =
      results;

    if (faultsResult.status === "fulfilled") {
      setFaultRequests(faultsResult.value);
    } else {
      setActionError(getErrorMessage(faultsResult.reason));
    }

    if (bookingsResult.status === "fulfilled") {
      setBookings(bookingsResult.value);
    } else if (faultsResult.status === "fulfilled") {
      // اگر خطای خرابی‌ها از قبل نمایش داده شده، آن را با خطای رزرو جایگزین نکن.
      setActionError(getErrorMessage(bookingsResult.reason));
    }

    if (announcementsResult.status === "fulfilled") {
      setAnnouncements(announcementsResult.value);
    }

    // خطای مسئولیت‌ها مانع داشبورد نمی‌شود؛ بخش فقط وقتی داده دارد نمایش می‌یابد.
    if (respResult.status === "fulfilled") {
      setResponsibilities(respResult.value);
    }

    setIsLoading(false);
  }, [organizationId]);

  // بارگذاری اولیه‌ی داده‌ها هنگام ورود به داشبورد.
  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  /**
   * خروج از حساب:
   * ابتدا refresh token در سرور بلک‌لیست می‌شود (خطای شبکه مانع خروج نمی‌شود)
   * و سپس نشست محلی پاک و کاربر به صفحه ورود فرستاده می‌شود.
   */
  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);

    const refresh = getRefreshToken();

    if (refresh) {
      try {
        await logoutRequest(refresh);
      } catch {
        // بلک‌لیست کردن refresh در سرور بهترین‌تلاش است؛ خروج محلی انجام می‌شود.
      }
    }

    clearAuthSession();
    navigate("/login", { replace: true });
  }

  /** لغو واقعی درخواست خرابی در سرور و تازه‌سازی لیست. */
  async function handleConfirmCancelFault() {
    if (!faultToCancel || cancellingFaultId !== null) return;

    const targetFault = faultToCancel;
    setActionError("");
    setCancellingFaultId(targetFault.id);

    try {
      await cancelMaintenanceRequest(targetFault.id);
      await loadFaults();
      setFaultToCancel(null);
    } catch (error) {
      setActionError(getErrorMessage(error));
      setFaultToCancel(null);
      await loadFaults().catch(() => undefined);
    } finally {
      setCancellingFaultId(null);
    }
  }

  /** لغو واقعی رزرو در سرور و تازه‌سازی لیست رزروها. */
  async function handleConfirmCancelBooking() {
    if (!bookingToCancel || cancellingBookingId !== null) return;

    const targetBooking = bookingToCancel;
    setActionError("");
    setCancellingBookingId(targetBooking.id);

    try {
      await cancelReservation(targetBooking.id);
      await loadBookings();
      setBookingToCancel(null);
    } catch (error) {
      setActionError(getErrorMessage(error));
      setBookingToCancel(null);
      await loadBookings().catch(() => undefined);
    } finally {
      setCancellingBookingId(null);
    }
  }

  // بدون نشست معتبر، داشبورد نمایش داده نمی‌شود و کاربر به ورود هدایت می‌شود.
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  // رزروهای پیش‌رو برای کارت خانه؛ رزروهای گذشته/لغوشده در تب رزروها می‌مانند.
  const upcomingBookings = bookings.filter(
    (booking) => booking.status === "reserved" && isUpcoming(booking)
  );

  return (
    <div className="dashboard-page" dir="rtl">
      {/* هدر */}
      <header className="dashboard-header">
        <button
          type="button"
          className="profile-button"
          aria-label="پروفایل دانشجو"
          aria-expanded={isProfileOpen}
          onClick={() => setIsProfileOpen((open) => !open)}
        >
          <UserRound size={20} />
        </button>

        {isProfileOpen && (
          <ProfilePanel
            onClose={() => setIsProfileOpen(false)}
            onLogout={handleLogout}
            isLoggingOut={isLoggingOut}
          />
        )}
      </header>

      <main className="dashboard-main">
        {actionError && (
          <div className="fault-alert-banner" role="alert">
            <span>{actionError}</span>
            <button
              type="button"
              className="fault-alert-close"
              onClick={() => setActionError("")}
              aria-label="بستن پیام خطا"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* صفحه خانه */}
        {activeTab === "home" && (
          <>
            <AnnouncementSlider announcements={announcements} />

            {/* دسترسی سریع */}
            <section className="quick-actions">
              <button
                type="button"
                className="quick-action"
                onClick={() => navigate("/dashboard/report-fault")}
              >
                <Wrench size={27} />
                <span>ثبت خرابی</span>
              </button>

              <button
                type="button"
                className="quick-action"
                onClick={() => navigate("/dashboard/new-booking")}
              >
                <CalendarDays size={27} />
                <span>رزرو خدمات</span>
              </button>
            </section>

            {/* مسئولیت‌های دانشجو؛ فقط برای دانشجوی مسئول نمایش داده می‌شود */}
            {responsibilities.length > 0 && (
              <section className="responsibility-summary">
                <div className="section-header">
                  <h2>مسئولیت‌های من</h2>

                  <span className="responsibility-count">
                    {responsibilities.length.toLocaleString("fa-IR")} مسئولیت
                  </span>
                </div>

                <p className="responsibility-summary-text">
                  مدیریت رزرو خدماتی که مسئولیت آن‌ها به شما سپرده شده است.
                </p>

                <div className="responsibility-cards">
                  {responsibilities.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="responsibility-entry"
                      onClick={() =>
                        navigate(`/dashboard/responsibilities/${item.id}`)
                      }
                    >
                      <span className="responsibility-entry-icon">
                        {item.kind === "washing_machine" ? (
                          <WashingMachine size={22} />
                        ) : (
                          <Wind size={22} />
                        )}
                      </span>

                      <span className="responsibility-entry-text">
                        <strong>{item.title}</strong>
                        <span>
                          مشاهده رزروها و بررسی عدم حضور دانشجویان
                        </span>
                      </span>

                      <span className="responsibility-entry-link">
                        مشاهده رزروها
                        <ChevronLeft size={14} />
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* کنار هم قرار گرفتن آخرین درخواست‌های خرابی و رزروهای پیش‌رو */}
            <div className="dashboard-two-col">
              {/* آخرین درخواست‌های خرابی */}
              <section className="dashboard-section">
                <div className="section-header">
                  <h2>آخرین درخواست‌های خرابی</h2>

                  <button
                    type="button"
                    onClick={() => setActiveTab("requests")}
                  >
                    مشاهده همه
                    <ChevronLeft size={15} />
                  </button>
                </div>

                <div className="fault-list">
                  {isLoading && faultRequests.length === 0 ? (
                    <p>در حال دریافت درخواست‌ها...</p>
                  ) : faultRequests.length > 0 ? (
                    faultRequests.map((fault) => (
                      <FaultCard
                        key={fault.id}
                        fault={fault}
                        onRequestCancel={(item) => {
                          setActionError("");
                          setFaultToCancel(item);
                        }}
                        isCancelling={cancellingFaultId === fault.id}
                      />
                    ))
                  ) : (
                    <p>هنوز درخواستی ثبت نکرده‌اید.</p>
                  )}
                </div>
              </section>

              {/* رزروهای پیش‌رو */}
              <section className="dashboard-section">
                <div className="section-header">
                  <h2>رزروهای پیش‌رو</h2>

                  <button
                    type="button"
                    onClick={() => setActiveTab("bookings")}
                  >
                    مشاهده همه
                    <ChevronLeft size={15} />
                  </button>
                </div>

                <div className="section-list">
                  {isLoading && bookings.length === 0 ? (
                    <p>در حال دریافت رزروها...</p>
                  ) : upcomingBookings.length > 0 ? (
                    upcomingBookings.map((booking) => (
                      <BookingCard
                        key={booking.id}
                        booking={booking}
                        onRequestCancel={(item) => {
                          setActionError("");
                          setBookingToCancel(item);
                        }}
                        isCancelling={cancellingBookingId === booking.id}
                      />
                    ))
                  ) : (
                    <p>هنوز رزروی ثبت نکرده‌اید.</p>
                  )}
                </div>
              </section>
            </div>

            {/* اطلاعات خوابگاه از بک‌اند */}
            {studentProfile && (
              <div className="student-room-info">
                <span>{studentProfile.dormitory_name}</span>

                <span>
                  ساختمان {studentProfile.building}، اتاق{" "}
                  {studentProfile.room_number}
                </span>
              </div>
            )}
          </>
        )}

        {/* صفحه درخواست‌های خرابی */}
        {activeTab === "requests" && (
          <>
            <button
              type="button"
              className="primary-form-button"
              onClick={() => navigate("/dashboard/report-fault")}
            >
              ثبت خرابی جدید
            </button>

            <section className="dashboard-section">
              <div className="section-header">
                <h2>درخواست‌های خرابی من</h2>
              </div>

              <div className="fault-list">
                {isLoading && faultRequests.length === 0 ? (
                  <p>در حال دریافت درخواست‌ها...</p>
                ) : faultRequests.length > 0 ? (
                  faultRequests.map((fault) => (
                    <FaultCard
                      key={fault.id}
                      fault={fault}
                      onRequestCancel={(item) => {
                        setActionError("");
                        setFaultToCancel(item);
                      }}
                      isCancelling={cancellingFaultId === fault.id}
                    />
                  ))
                ) : (
                  <p>هنوز درخواستی ثبت نکرده‌اید.</p>
                )}
              </div>
            </section>
          </>
        )}

        {/* صفحه رزروها */}
        {activeTab === "bookings" && (
          <>
            <button
              type="button"
              className="primary-form-button"
              onClick={() => navigate("/dashboard/new-booking")}
            >
              ثبت رزرو جدید
            </button>

            <section className="dashboard-section">
              <div className="section-header">
                <h2>رزروهای من</h2>
              </div>

              <div className="section-list">
                {isLoading && bookings.length === 0 ? (
                  <p>در حال دریافت رزروها...</p>
                ) : bookings.length > 0 ? (
                  bookings.map((booking) => (
                    <BookingCard
                      key={booking.id}
                      booking={booking}
                      onRequestCancel={(item) => {
                        setActionError("");
                        setBookingToCancel(item);
                      }}
                      isCancelling={cancellingBookingId === booking.id}
                    />
                  ))
                ) : (
                  <p>هنوز رزروی ثبت نکرده‌اید.</p>
                )}
              </div>
            </section>
          </>
        )}

        {/* صفحه اطلاعیه‌ها: فهرست صفحه‌بندی‌شده */}
        {activeTab === "announcements" && (
          <AnnouncementsList
            announcements={announcements}
            isLoading={isLoading}
          />
        )}
      </main>

      {faultToCancel && (
        <CancelFaultConfirmModal
          fault={faultToCancel}
          isSubmitting={cancellingFaultId === faultToCancel.id}
          onConfirm={handleConfirmCancelFault}
          onClose={() => {
            if (cancellingFaultId === null) {
              setFaultToCancel(null);
            }
          }}
        />
      )}

      {bookingToCancel && (
        <CancelBookingConfirmModal
          booking={bookingToCancel}
          isSubmitting={cancellingBookingId === bookingToCancel.id}
          onConfirm={handleConfirmCancelBooking}
          onClose={() => {
            if (cancellingBookingId === null) {
              setBookingToCancel(null);
            }
          }}
        />
      )}

      <BottomNav activeTab={activeTab} onChange={setActiveTab} />
    </div>
  );
}

export default StudentDashboard;
