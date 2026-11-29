import { useState } from "react";
import { useNavigate } from "react-router-dom";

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
} from "lucide-react";

import "./StudentDashboard.css";

import {
  mockAnnouncements,
  mockBookings,
  mockFaultRequests,
} from "./data/mockData";

import type {
  DashboardTab,
  ServiceBooking,
} from "./types";

import type { FaultRequest } from "../../../types/maintenance";
import {
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";
import * as maintenanceService from "../../../services/maintenanceService";

// تاریخ اطلاعیه
function getAnnouncementDate(
  announcement: (typeof mockAnnouncements)[number]
) {
  const item = announcement as typeof announcement & {
    created_at?: string;
  };

  if (!item.created_at) return null;

  const date = new Date(item.created_at);

  if (Number.isNaN(date.getTime())) return null;

  return date.toLocaleDateString("fa-IR");
}

// فراخوانی واقعی لغو درخواست خرابی به بک‌اند
async function cancelMaintenanceRequestOnBackend(
  fault: FaultRequest,
  organizationId?: string | number
): Promise<void> {
  const serviceObj = maintenanceService as unknown as {
    cancelMaintenanceRequest?: (
      id: string | number,
      orgId?: string | number
    ) => Promise<unknown>;
    deleteMaintenanceRequest?: (
      id: string | number,
      orgId?: string | number
    ) => Promise<unknown>;
    updateMaintenanceRequestStatus?: (
      id: string | number,
      status: string,
      orgId?: string | number
    ) => Promise<unknown>;
  };

  if (typeof serviceObj.cancelMaintenanceRequest === "function") {
    await serviceObj.cancelMaintenanceRequest(fault.id, organizationId);
    return;
  }

  if (typeof serviceObj.deleteMaintenanceRequest === "function") {
    await serviceObj.deleteMaintenanceRequest(fault.id, organizationId);
    return;
  }

  if (typeof serviceObj.updateMaintenanceRequestStatus === "function") {
    await serviceObj.updateMaintenanceRequestStatus(
      fault.id,
      "cancelled",
      organizationId
    );
    return;
  }

  throw new Error("امکان لغو درخواست در سرویس خرابی تعریف نشده است.");
}

// وضعیت رزرو
function BookingStatusLabel({
  booking,
}: {
  booking: ServiceBooking;
}) {
  return (
    <span className="status-label">
      {booking.status_display}
    </span>
  );
}

// کارت رزرو
function BookingCard({
  booking,
  onRequestCancel,
  isCancelling,
}: {
  booking: ServiceBooking;
  onRequestCancel: (booking: ServiceBooking) => void;
  isCancelling: boolean;
}) {
  const isWashingMachine =
    booking.service_type === "washing_machine";

  const canCancel = booking.status !== "cancelled";

  return (
    <div className="booking-card">
      <div className="item-icon">
        {isWashingMachine ? (
          <WashingMachine size={25} />
        ) : (
          <Wind size={25} />
        )}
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

// کارت درخواست خرابی
function FaultCard({
  fault,
  onRequestCancel,
  isCancelling,
}: {
  fault: FaultRequest;
  onRequestCancel: (fault: FaultRequest) => void;
  isCancelling: boolean;
}) {
  const canCancel =
    fault.status !== "cancelled" && fault.status !== "completed";

  return (
    <div className="fault-card">
      <div className="fault-info">
        <h3>{fault.title}</h3>
        <p>
          {new Date(fault.created_at).toLocaleDateString("fa-IR")}
        </p>
      </div>

      <div className="fault-card-actions">
        <span className="status-label">
          {fault.status_display}
        </span>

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

// مدال تأیید لغو درخواست خرابی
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
          <h3 id="cancel-fault-modal-title">
            لغو درخواست خرابی
          </h3>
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

// مدال تأیید لغو رزرو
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
          <h3 id="cancel-booking-modal-title">
            لغو رزرو
          </h3>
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
          آیا مطمئن هستید که می‌خواهید رزرو «{booking.service_title}» در بازه «{booking.time_slot}» را لغو کنید؟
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

// اسلایدشو اطلاعیه‌ها؛ فقط در صفحه خانه
function AnnouncementSlider() {
  const [currentIndex, setCurrentIndex] = useState(0);

  const announcement = mockAnnouncements[currentIndex];

  function showPrevious() {
    setCurrentIndex((current) =>
      current === 0
        ? mockAnnouncements.length - 1
        : current - 1
    );
  }

  function showNext() {
    setCurrentIndex((current) =>
      current === mockAnnouncements.length - 1
        ? 0
        : current + 1
    );
  }

  if (!announcement) return null;

  const announcementDate = getAnnouncementDate(announcement);

  return (
    <section className="announcement-card">
      <div className="announcement-content">
        <span className="section-eyebrow">
          اطلاعیه‌های خوابگاه
        </span>

        <h2>{announcement.title}</h2>

        <p>{announcement.description}</p>

        {announcementDate && (
          <span className="announcement-date">
            تاریخ انتشار: {announcementDate}
          </span>
        )}
      </div>

      {mockAnnouncements.length > 1 && (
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
            {mockAnnouncements.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`slider-dot ${
                  index === currentIndex ? "active" : ""
                }`}
                onClick={() => setCurrentIndex(index)}
                aria-label={`رفتن به اطلاعیه ${index + 1}`}
                aria-current={
                  index === currentIndex ? "true" : undefined
                }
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

// فهرست اطلاعیه‌ها با صفحه‌بندی
function AnnouncementsList() {
  const [currentPage, setCurrentPage] = useState(1);

  const itemsPerPage = 7;
  const totalPages = Math.ceil(
    mockAnnouncements.length / itemsPerPage
  );

  const startIndex = (currentPage - 1) * itemsPerPage;

  const visibleAnnouncements = mockAnnouncements.slice(
    startIndex,
    startIndex + itemsPerPage
  );

  function goToPreviousPage() {
    setCurrentPage((page) => Math.max(1, page - 1));
  }

  function goToNextPage() {
    setCurrentPage((page) =>
      Math.min(totalPages, page + 1)
    );
  }

  return (
    <section className="announcements-page">
      <div className="section-header">
        <h2>اطلاعیه‌های خوابگاه</h2>

        <span className="announcements-count">
          {mockAnnouncements.length} اطلاعیه
        </span>
      </div>

      {visibleAnnouncements.length > 0 ? (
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
                    <span className="announcement-date">
                      {date}
                    </span>
                  )}

                  <p>{announcement.description}</p>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          هنوز اطلاعیه‌ای ثبت نشده است.
        </div>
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
              className={
                currentPage === page ? "active" : ""
              }
              onClick={() => setCurrentPage(page)}
              aria-current={
                currentPage === page ? "page" : undefined
              }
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

// پنل پروفایل
function ProfilePanel({
  onClose,
}: {
  onClose: () => void;
}) {
  const session = getAuthSession();
  const user = session?.user;

  const profile = user?.profile;

  const studentProfile =
    profile && "student_number" in profile
      ? profile
      : null;

  return (
    <div className="profile-panel">
      <div className="profile-panel-header">
        <div className="profile-avatar">
          <UserRound size={22} />
        </div>

        <div className="profile-name">
          <strong>
            {user?.full_name || "کاربر"}
          </strong>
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
          <strong>
            {studentProfile?.student_number || "ثبت نشده"}
          </strong>
        </div>

        <div>
          <span>شماره تماس</span>
          <strong>
            {user?.phone_number || "ثبت نشده"}
          </strong>
        </div>

        <div>
          <span>خوابگاه</span>
          <strong>
            {studentProfile?.dormitory_name || "ثبت نشده"}
          </strong>
        </div>

        <div>
          <span>ساختمان</span>
          <strong>
            {studentProfile?.building || "ثبت نشده"}
          </strong>
        </div>

        <div>
          <span>شماره اتاق</span>
          <strong>
            {studentProfile?.room_number || "ثبت نشده"}
          </strong>
        </div>

        <div>
          <span>ایمیل</span>
          <strong>
            {user?.email || "ثبت نشده"}
          </strong>
        </div>
      </div>
    </div>
  );
}

// نوار پایین صفحه
function BottomNav({
  activeTab,
  onChange,
}: {
  activeTab: DashboardTab;
  onChange: (tab: DashboardTab) => void;
}) {
  const items = [
    {
      id: "home" as const,
      label: "خانه",
      icon: Home,
    },
    {
      id: "requests" as const,
      label: "درخواست‌ها",
      icon: Wrench,
    },
    {
      id: "bookings" as const,
      label: "رزروها",
      icon: CalendarDays,
    },
    {
      id: "announcements" as const,
      label: "اطلاعیه‌ها",
      icon: Megaphone,
    },
  ];

  return (
    <nav className="bottom-nav">
      {items.map((item) => {
        const Icon = item.icon;

        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${
              activeTab === item.id ? "active" : ""
            }`}
            onClick={() => onChange(item.id)}
            aria-current={
              activeTab === item.id ? "page" : undefined
            }
          >
            <Icon size={21} strokeWidth={1.7} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// صفحه داشبورد دانشجو
function StudentDashboard() {
  const [activeTab, setActiveTab] =
    useState<DashboardTab>("home");

  const [isProfileOpen, setIsProfileOpen] =
    useState(false);

  const [faultRequests, setFaultRequests] =
    useState<FaultRequest[]>(mockFaultRequests);

  const [bookings, setBookings] =
    useState<ServiceBooking[]>(mockBookings);

  const [faultToCancel, setFaultToCancel] =
    useState<FaultRequest | null>(null);

  const [bookingToCancel, setBookingToCancel] =
    useState<ServiceBooking | null>(null);

  const [cancellingFaultId, setCancellingFaultId] =
    useState<string | number | null>(null);

  const [cancellingBookingId, setCancellingBookingId] =
    useState<string | number | null>(null);

  const [actionError, setActionError] = useState("");

  const navigate = useNavigate();

  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const user = session?.user;

  const profile = user?.profile;

  const studentProfile =
    profile && "student_number" in profile
      ? profile
      : null;

  async function handleConfirmCancelFault() {
    if (!faultToCancel || cancellingFaultId !== null) return;

    const targetFault = faultToCancel;
    setActionError("");
    setCancellingFaultId(targetFault.id);

    try {
      await cancelMaintenanceRequestOnBackend(
        targetFault,
        organization?.organization_id
      );

      setFaultRequests((prev) =>
        prev.map((item) =>
          item.id === targetFault.id
            ? {
                ...item,
                status: "cancelled",
                status_display: "لغوشده",
              }
            : item
        )
      );

      setFaultToCancel(null);
    } catch (err) {
      if (err instanceof TypeError) {
        setActionError("ارتباط با سرور برقرار نشد. دوباره تلاش کنید.");
      } else if (err instanceof Error) {
        setActionError(err.message || "خطا در لغو درخواست خرابی رخ داد.");
      } else {
        setActionError("خطای غیرمنتظره‌ای هنگام لغو درخواست رخ داد.");
      }
      setFaultToCancel(null);
    } finally {
      setCancellingFaultId(null);
    }
  }

  function handleConfirmCancelBooking() {
    if (!bookingToCancel || cancellingBookingId !== null) return;

    const targetBooking = bookingToCancel;
    setActionError("");
    setCancellingBookingId(targetBooking.id);

    try {
      setBookings((prev) =>
        prev.map((item) =>
          item.id === targetBooking.id
            ? {
                ...item,
                status: "cancelled",
                status_display: "لغوشده",
              }
            : item
        )
      );

      setBookingToCancel(null);
    } catch {
      setActionError("خطا در لغو رزرو رخ داد. دوباره تلاش کنید.");
      setBookingToCancel(null);
    } finally {
      setCancellingBookingId(null);
    }
  }

  return (
    <div className="dashboard-page" dir="rtl">
      {/* هدر */}
      <header className="dashboard-header">
        <button
          type="button"
          className="profile-button"
          aria-label="پروفایل دانشجو"
          aria-expanded={isProfileOpen}
          onClick={() =>
            setIsProfileOpen((open) => !open)
          }
        >
          <UserRound size={20} />
        </button>

        {isProfileOpen && (
          <ProfilePanel
            onClose={() => setIsProfileOpen(false)}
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
            <AnnouncementSlider />

            {/* دسترسی سریع */}
            <section className="quick-actions">
              <button
                type="button"
                className="quick-action"
                onClick={() =>
                  navigate("/dashboard/report-fault")
                }
              >
                <Wrench size={27} />
                <span>ثبت خرابی</span>
              </button>

              <button
                type="button"
                className="quick-action"
                onClick={() =>
                  navigate("/dashboard/new-booking")
                }
              >
                <CalendarDays size={27} />
                <span>رزرو خدمات</span>
              </button>
            </section>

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
                  {faultRequests.length > 0 ? (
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
                  {bookings.length > 0 ? (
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
              onClick={() =>
                navigate("/dashboard/report-fault")
              }
            >
              ثبت خرابی جدید
            </button>

            <section className="dashboard-section">
              <div className="section-header">
                <h2>درخواست‌های خرابی من</h2>
              </div>

              <div className="fault-list">
                {faultRequests.length > 0 ? (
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
              onClick={() =>
                navigate("/dashboard/new-booking")
              }
            >
              ثبت رزرو جدید
            </button>

            <section className="dashboard-section">
              <div className="section-header">
                <h2>رزروهای من</h2>
              </div>

              <div className="section-list">
                {bookings.length > 0 ? (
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
          <AnnouncementsList />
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

      <BottomNav
        activeTab={activeTab}
        onChange={setActiveTab}
      />
    </div>
  );
}

export default StudentDashboard;