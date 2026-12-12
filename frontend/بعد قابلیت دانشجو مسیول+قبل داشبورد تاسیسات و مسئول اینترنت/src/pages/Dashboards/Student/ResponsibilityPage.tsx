import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  WashingMachine,
  Wind,
  X,
} from "lucide-react";

import type {
  StaffReservation,
  StudentResponsibility,
} from "./types";
import {
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";
import {
  cancelStaffReservation,
  fetchMyResponsibilities,
  fetchStaffReservations,
  fetchPolicyHours,
  getStaffCancelState,
  responsibilityServiceLabel,
  STAFF_CANCEL_GRACE_MINUTES,
} from "../../../services/responsibilityService";
import { formatTimeFa } from "../../../services/reservationService";
import { getErrorMessage } from "../../../services/http";

import "./ResponsibilityPage.css";

const persianCalendar = { calendar: persian, locale: persian_fa };

/** تاریخ میلادی محلی را به قالب `YYYY-MM-DD` تبدیل می‌کند. */
function toLocalISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** امروز به تقویم شمسی. */
function getToday(): DateObject {
  return new DateObject(persianCalendar).set({
    hour: 0,
    minute: 0,
    second: 0,
    millisecond: 0,
  });
}

/** برچسب فارسی وضعیت رزرو در پنل مسئول. */
function reservationStatusLabel(reservation: StaffReservation): string {
  if (reservation.status === "cancelled") {
    if (reservation.cancelled_by === "staff") return "لغوشده توسط مسئول";
    if (reservation.cancelled_by === "student") return "لغوشده توسط دانشجو";
    return reservation.status_display ?? "لغوشده";
  }

  if (reservation.status === "completed") return "تکمیل‌شده";

  return reservation.status_display ?? "فعال";
}

/** رنگ و ظاهر برچسب وضعیت. */
function reservationStatusClass(reservation: StaffReservation): string {
  if (reservation.status === "reserved") return "resp-status is-active";
  if (reservation.status === "completed") return "resp-status is-done";
  return reservation.cancelled_by === "staff"
    ? "resp-status is-cancelled-staff"
    : "resp-status is-cancelled-student";
}

/** متن توضیح زیر رزرو لغوشده. */
function reservationNote(reservation: StaffReservation): string | null {
  if (reservation.status !== "cancelled") return null;

  if (reservation.cancelled_by === "staff") {
    return "به علت عدم حضور و پس از گذشت مهلت مجاز لغو شده است.";
  }

  if (reservation.cancelled_by === "student") {
    return "این رزرو توسط خود دانشجو لغو شده است.";
  }

  return null;
}

/**
 * صفحه‌ی مدیریت رزروهای یک وسیله که مسئولیت آن به دانشجو سپرده شده است.
 *
 * داده‌ها:
 * - مسئولیت‌ها از `my-responsibilities/` (یا `special_assignments` نشست)
 * - رزروهای روز از `staff-reservations/?date=`
 * - ساعات فعالیت از سیاست واقعی `resources/`
 * - لغو با `staff-reservations/{id}/cancel/` و اعتبارسنجی نهایی در بک‌اند
 */
function ResponsibilityPage() {
  const navigate = useNavigate();
  const { responsibilityId } = useParams<{ responsibilityId: string }>();

  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const organizationId = organization?.organization_id;

  const [responsibilities, setResponsibilities] = useState<
    StudentResponsibility[]
  >([]);
  const [isLoadingResponsibilities, setIsLoadingResponsibilities] =
    useState(true);
  const [loadError, setLoadError] = useState("");

  const [hours, setHours] = useState<{ start: string; end: string } | null>(
    null
  );

  const [selectedDate, setSelectedDate] = useState<DateObject>(getToday);
  const [reservations, setReservations] = useState<StaffReservation[]>([]);
  const [isLoadingReservations, setIsLoadingReservations] = useState(false);
  const [reservationsError, setReservationsError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [now, setNow] = useState(() => Date.now());

  const [reservationToCancel, setReservationToCancel] =
    useState<StaffReservation | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const dateIso = toLocalISO(selectedDate.toDate());
  const isToday = dateIso === toLocalISO(new Date());

  const responsibility = useMemo(
    () =>
      responsibilities.find(
        (item) => String(item.id) === String(responsibilityId ?? "")
      ) ?? null,
    [responsibilities, responsibilityId]
  );

  // مهلت لغو با گذشت زمان تغییر می‌کند؛ وضعیت دکمه‌ها زنده به‌روز می‌شود.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  /** بارگذاری مسئولیت‌ها و ساعات فعالیت وسیله. */
  const loadResponsibilities = useCallback(async () => {
    if (!organizationId) {
      setIsLoadingResponsibilities(false);
      setLoadError("برای حساب شما سازمانی ثبت نشده است.");
      return;
    }

    setIsLoadingResponsibilities(true);
    setLoadError("");

    try {
      const list = await fetchMyResponsibilities(organizationId);
      setResponsibilities(list);
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setIsLoadingResponsibilities(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void loadResponsibilities();
  }, [loadResponsibilities]);

  // ساعات فعالیت از سیاست بک‌اند؛ خطای آن مانع مدیریت رزروها نیست.
  useEffect(() => {
    if (!organizationId || !responsibility) return;

    let isMounted = true;

    fetchPolicyHours(organizationId, responsibility.kind)
      .then((result) => {
        if (isMounted) setHours(result);
      })
      .catch(() => {
        if (isMounted) setHours(null);
      });

    return () => {
      isMounted = false;
    };
  }, [organizationId, responsibility]);

  /** رزروهای روز انتخاب‌شده. */
  useEffect(() => {
    if (!organizationId || !responsibility) return;

    const controller = new AbortController();
    let isMounted = true;

    async function loadReservations() {
      setIsLoadingReservations(true);
      setReservationsError("");
      setReservations([]);

      try {
        const list = await fetchStaffReservations(
          organizationId as number,
          responsibility as StudentResponsibility,
          dateIso,
          controller.signal
        );

        if (isMounted) setReservations(list);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (isMounted) setReservationsError(getErrorMessage(error));
      } finally {
        if (isMounted) setIsLoadingReservations(false);
      }
    }

    void loadReservations();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [organizationId, responsibility, dateIso, reloadKey]);

  function handleStepDay(step: number) {
    setSuccessMessage("");
    setActionError("");
    setSelectedDate((current) => current.add(step, "day"));
  }

  function handleGoToday() {
    setSuccessMessage("");
    setActionError("");
    setSelectedDate(getToday());
  }

  /** لغو رزرو توسط مسئول؛ لیست پس از پاسخ سرور تازه می‌شود. */
  async function handleConfirmCancel() {
    if (!organizationId || !reservationToCancel || isCancelling) return;

    const target = reservationToCancel;

    setIsCancelling(true);
    setActionError("");

    try {
      await cancelStaffReservation(organizationId, target.id);
      setReservationToCancel(null);
      setSuccessMessage("رزرو با موفقیت لغو شد.");
      setReloadKey((key) => key + 1);
    } catch (error) {
      setActionError(getErrorMessage(error));
      setReservationToCancel(null);
      setReloadKey((key) => key + 1);
    } finally {
      setIsCancelling(false);
      setNow(Date.now());
    }
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  const notFound =
    !isLoadingResponsibilities &&
    !loadError &&
    responsibilities.length > 0 &&
    !responsibility;

  const noResponsibility =
    !isLoadingResponsibilities && !loadError && responsibilities.length === 0;

  return (
    <main className="responsibility-page" dir="rtl">
      <div className="responsibility-container">
        <div className="responsibility-top-bar">
          <button
            type="button"
            className="form-back-button"
            onClick={() => navigate("/dashboard")}
          >
            <span>&gt;</span>
            بازگشت
          </button>
        </div>

        {isLoadingResponsibilities && (
          <p className="responsibility-message">در حال دریافت مسئولیت‌ها...</p>
        )}

        {loadError && (
          <div className="responsibility-card">
            <p className="responsibility-error">{loadError}</p>
            <button
              type="button"
              className="responsibility-retry"
              onClick={() => void loadResponsibilities()}
            >
              تلاش مجدد
            </button>
          </div>
        )}

        {(notFound || noResponsibility) && (
          <div className="responsibility-card">
            <p className="responsibility-error">
              این وسیله در حوزه مسئولیت شما نیست.
            </p>
            <button
              type="button"
              className="responsibility-retry"
              onClick={() => navigate("/dashboard")}
            >
              بازگشت به داشبورد
            </button>
          </div>
        )}

        {responsibility && (
          <>
            <section className="responsibility-hero">
              <div className="responsibility-hero-icon">
                {responsibility.kind === "washing_machine" ? (
                  <WashingMachine size={26} />
                ) : (
                  <Wind size={26} />
                )}
              </div>

              <div className="responsibility-hero-text">
                <div className="responsibility-hero-title">
                  <h1>
                    مدیریت {responsibilityServiceLabel(responsibility.kind)}
                  </h1>
                  <span
                    className={`responsibility-chip ${
                      responsibility.is_active ? "is-active" : "is-inactive"
                    }`}
                  >
                    {responsibility.is_active ? "فعال" : "غیرفعال"}
                  </span>
                </div>
                <p>مشاهده و مدیریت وضعیت رزروها</p>
              </div>
            </section>

            <section className="responsibility-hours">
              <span className="responsibility-hours-label">
                ساعات فعالیت وسیله
              </span>

              {hours ? (
                <>
                  <strong>
                    {hours.start.replace(":", "‏:‏")} تا{" "}
                    {hours.end.replace(":", "‏:‏")}
                  </strong>
                  <span className="responsibility-hours-note">
                    هر روز · طبق برنامه ثبت‌شده در سامانه
                  </span>
                </>
              ) : (
                <span className="responsibility-hours-note">
                  ساعات فعالیت توسط سامانه تعیین می‌شود.
                </span>
              )}
            </section>

            {successMessage && (
              <div className="responsibility-success" role="status">
                <span>{successMessage}</span>
                <button
                  type="button"
                  onClick={() => setSuccessMessage("")}
                  aria-label="بستن پیام موفقیت"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {actionError && (
              <div className="responsibility-alert" role="alert">
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError("")}
                  aria-label="بستن پیام خطا"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <section className="responsibility-card">
              <div className="responsibility-day-bar">
                <button
                  type="button"
                  className="responsibility-day-nav"
                  onClick={() => handleStepDay(-1)}
                  aria-label="روز قبل"
                >
                  <ChevronRight size={17} />
                </button>

                <div className="responsibility-day-label">
                  <CalendarDays size={16} />
                  <strong>
                    {isToday
                      ? "امروز"
                      : selectedDate.format("dddd D MMMM")}
                  </strong>
                  {isToday && (
                    <span className="responsibility-day-date">
                      {selectedDate.format("D MMMM")}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="responsibility-day-nav"
                  onClick={() => handleStepDay(1)}
                  aria-label="روز بعد"
                >
                  <ChevronLeft size={17} />
                </button>
              </div>

              {!isToday && (
                <button
                  type="button"
                  className="responsibility-today-button"
                  onClick={handleGoToday}
                >
                  بازگشت به امروز
                </button>
              )}

              <div className="responsibility-list-head">
                <h2>رزروهای روز انتخاب‌شده</h2>
                <span>
                  {isLoadingReservations
                    ? "در حال دریافت..."
                    : `${reservations.length} رزرو`}
                </span>
              </div>

              {reservationsError ? (
                <div className="responsibility-empty">
                  <p className="responsibility-error">{reservationsError}</p>
                  <button
                    type="button"
                    className="responsibility-retry"
                    onClick={() => setReloadKey((key) => key + 1)}
                  >
                    تلاش مجدد
                  </button>
                </div>
              ) : isLoadingReservations ? (
                <p className="responsibility-message">
                  در حال دریافت رزروها...
                </p>
              ) : reservations.length === 0 ? (
                <p className="responsibility-empty-text">
                  {isToday
                    ? "برای امروز رزروی ثبت نشده است."
                    : "برای این تاریخ رزروی ثبت نشده است."}
                </p>
              ) : (
                <div className="responsibility-reservations">
                  {reservations.map((reservation) => {
                    const cancelState = getStaffCancelState(reservation, now);
                    const note = reservationNote(reservation);

                    return (
                      <div
                        key={reservation.id}
                        className={`resp-reservation ${
                          reservation.status === "reserved" ? "" : "is-closed"
                        }`}
                      >
                        <div className="resp-reservation-main">
                          <div className="resp-reservation-time">
                            <span>
                              {formatTimeFa(reservation.start_datetime)} تا{" "}
                              {formatTimeFa(reservation.end_datetime)}
                            </span>
                            <span
                              className={reservationStatusClass(reservation)}
                            >
                              {reservationStatusLabel(reservation)}
                            </span>
                          </div>

                          <div className="resp-reservation-student">
                            <strong>{reservation.student_name}</strong>
                            <span>
                              شماره دانشجویی: {reservation.student_number}
                            </span>
                            {reservation.unit_label && (
                              <span>محل: {reservation.unit_label}</span>
                            )}
                          </div>
                        </div>

                        {reservation.status === "reserved" && (
                          <div className="resp-reservation-action">
                            <button
                              type="button"
                              className="resp-cancel-button"
                              disabled={!cancelState.allowed}
                              onClick={() => {
                                setActionError("");
                                setReservationToCancel(reservation);
                              }}
                            >
                              لغو رزرو
                            </button>

                            <span className="resp-reservation-note">
                              {cancelState.reason === "too_early"
                                ? `هنوز ${STAFF_CANCEL_GRACE_MINUTES} دقیقه از شروع رزرو نگذشته است.`
                                : cancelState.reason === "denied"
                                  ? "لغو این رزرو برای شما مجاز نیست."
                                  : "زمان مجاز لغو"}
                            </span>
                          </div>
                        )}

                        {note && (
                          <p className="resp-reservation-explanation">{note}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {reservationToCancel && (
        <div
          className="confirm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resp-cancel-title"
        >
          <div className="confirm-modal-card">
            <div className="confirm-modal-header">
              <h3 id="resp-cancel-title">لغو رزرو دانشجو</h3>
              <button
                type="button"
                className="profile-close-button"
                onClick={() => {
                  if (!isCancelling) setReservationToCancel(null);
                }}
                disabled={isCancelling}
                aria-label="بستن پنجره تأیید"
              >
                <X size={18} />
              </button>
            </div>

            <p className="confirm-modal-text">
              رزرو {formatTimeFa(reservationToCancel.start_datetime)} تا{" "}
              {formatTimeFa(reservationToCancel.end_datetime)} برای{" "}
              <strong>{reservationToCancel.student_name}</strong> لغو شود؟ این
              کار فقط به دلیل عدم حضور دانشجو انجام می‌شود.
            </p>

            <div className="confirm-modal-actions">
              <button
                type="button"
                className="confirm-secondary-button"
                onClick={() => setReservationToCancel(null)}
                disabled={isCancelling}
              >
                انصراف
              </button>
              <button
                type="button"
                className="confirm-danger-button"
                onClick={handleConfirmCancel}
                disabled={isCancelling}
              >
                {isCancelling ? "در حال لغو..." : "تأیید لغو"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default ResponsibilityPage;
