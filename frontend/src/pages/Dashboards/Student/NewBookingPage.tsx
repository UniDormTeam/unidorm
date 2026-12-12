import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import RawDatePicker, { DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";

import type {
  BookingDevice,
  BookingPolicy,
  DeviceSlot,
  ServiceBooking,
  ServiceType,
} from "./types";
import {
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";
import {
  createReservation,
  fetchBookingResources,
  fetchDeviceSlots,
  fetchMyReservations,
  findPolicy,
  formatTimeFa,
  serviceTypeLabel,
  toServiceType,
} from "../../../services/reservationService";
import { getErrorMessage } from "../../../services/http";

import "./StudentFormPages.css";

const DatePicker =
  (RawDatePicker as unknown as { default?: typeof RawDatePicker }).default ??
  RawDatePicker;

/** آیکون SVG هر نوع خدمت؛ دقیقاً همان آیکون‌های قبلی صفحه. */
function renderServiceIcon(type: ServiceType): ReactNode {
  if (type === "washing_machine") {
    return (
      <svg
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3.5" y="2.5" width="17" height="19" rx="2.5" />
        <line x1="3.5" y1="7.5" x2="20.5" y2="7.5" />
        <circle cx="7.5" cy="5" r="0.8" fill="currentColor" />
        <circle cx="10.5" cy="5" r="0.8" fill="currentColor" />
        <circle cx="12" cy="14.5" r="4.2" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9.5" cy="17.5" r="3.5" />
      <circle cx="9.5" cy="17.5" r="1.2" />
      <path d="M12.5 16.5L17.5 4.5" />
      <path d="M15.8 4.5h3.2" />
      <path d="M6 17.5H3.5v-2" />
    </svg>
  );
}

// دو خدمت قابل رزرو؛ ترتیب و برچسب‌ها مثل قبل است.
const services: { value: ServiceType; label: string; icon: ReactNode }[] = [
  {
    value: "washing_machine",
    label: "ماشین لباس‌شویی",
    icon: renderServiceIcon("washing_machine"),
  },
  {
    value: "vacuum_cleaner",
    label: "جاروبرقی",
    icon: renderServiceIcon("vacuum_cleaner"),
  },
];

// فیلدهای پروفایل که برای پیش‌فرض محل جاروبرقی استفاده می‌شوند.
interface StudentProfile {
  dormitory_name?: string;
  organization_name?: string;
  building?: string | number;
  block?: string | number;
  floor?: string | number;
  floor_number?: string | number;
  room_number?: string;
}

/** تاریخ میلادی محلی را به قالب `YYYY-MM-DD` تبدیل می‌کند. */
function toLocalISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** امروز به تقویم شمسی (بدون ساعت) برای حداقل تاریخ تقویم. */
function getPersianToday(): DateObject {
  return new DateObject({
    calendar: persian,
    locale: persian_fa,
  }).set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
}

/**
 * حداکثر تاریخ قابل انتخاب بر اساس سیاست بک‌اند.
 * `booking_open_day` تعداد روزهای جلوتر است (قرارداد: ۳ روز) و دیگر عدد ثابت
 * هفت‌روزه در فرانت استفاده نمی‌شود.
 */
function getPersianMaxDate(daysAhead: number): DateObject {
  return getPersianToday().add(Math.max(0, daysAhead), "days");
}

/** نمایش کوتاه شمسی تاریخ `YYYY-MM-DD` برای متن راهنما. */
function formatJalaliShort(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    day: "numeric",
    month: "long",
  }).format(dt);
}

/** تاریخ روز یک زمان ISO را بدون ساعت برمی‌گرداند (`YYYY-MM-DD`). */
function toDateKey(isoDateTime: string): string {
  // اگر سرور تاریخ خالص بفرستد، همان بخش تاریخ بدون تبدیل منطقه زمانی برگردانده می‌شود.
  const dateOnly = isoDateTime.match(/^(\d{4}-\d{2}-\d{2})/);

  if (dateOnly) return dateOnly[1];

  return toLocalISO(new Date(isoDateTime));
}

/**
 * صفحه رزرو خدمات خوابگاه.
 *
 * تمام داده‌ها از بک‌اند می‌آید:
 * - دستگاه‌های فعال و سیاست‌های رزرو از `resources/`
 * - سانس‌های هر دستگاه و روز از `slots/?date=`
 * - ثبت نهایی با `POST /organizations/reservations/{slot_id}/`
 *
 * محدودیت‌ها (تعداد رزرو روزانه، مهلت لغو، بازه سه‌روزه) از پاسخ بک‌اند خوانده
 * می‌شوند و فقط به‌عنوان راهنمای نمایشی به کاربر نشان داده می‌شوند؛ مرجع نهایی
 * اعتبارسنجی خود بک‌اند است.
 */
function NewBookingPage() {
  const navigate = useNavigate();
  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const profile = session?.user?.profile as StudentProfile | undefined;

  const organizationId = organization?.organization_id;

  const dormName =
    profile?.dormitory_name ??
    profile?.organization_name ??
    organization?.organization_name ??
    "";

  const isReyhaneh = dormName.includes("ریحانه");
  const isAminian = dormName.includes("امینیان");

  // برچسب محل جاروبرقی بر اساس خوابگاه (طبقه یا بلوک) مثل قبل.
  const unitLabel = isReyhaneh
    ? "شماره طبقه"
    : isAminian
      ? "شماره بلوک"
      : "شماره طبقه / بلوک";

  const initialUnit = isReyhaneh
    ? String(profile?.floor ?? profile?.floor_number ?? "")
    : isAminian
      ? String(profile?.building ?? profile?.block ?? "")
      : String(
          profile?.floor ??
            profile?.floor_number ??
            profile?.building ??
            profile?.block ??
            ""
        );

  const [service, setService] = useState<ServiceType | "">("");
  const [machineId, setMachineId] = useState("");
  const [unitValue, setUnitValue] = useState(initialUnit);
  const [date, setDate] = useState("");
  const [timeSlotId, setTimeSlotId] = useState("");

  const [devices, setDevices] = useState<BookingDevice[]>([]);
  const [policies, setPolicies] = useState<BookingPolicy[]>([]);
  const [myReservations, setMyReservations] = useState<ServiceBooking[]>([]);
  const [slots, setSlots] = useState<DeviceSlot[]>([]);

  const [isLoadingResources, setIsLoadingResources] = useState(true);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [slotsError, setSlotsError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSuccessful, setIsSuccessful] = useState(false);

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 600px)").matches
  );
  const [mobileStep, setMobileStep] = useState<1 | 2>(1);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 600px)");
    function onChange(e: MediaQueryListEvent) {
      setIsMobile((prev) => {
        if (prev !== e.matches) setMobileStep(1);
        return e.matches;
      });
    }
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // بارگذاری دستگاه‌ها، سیاست‌ها و رزروهای فعلی در ورود به صفحه.
  useEffect(() => {
    let isMounted = true;

    async function loadResources() {
      if (!organizationId) {
        setIsLoadingResources(false);
        setLoadError("برای حساب شما سازمانی ثبت نشده است.");
        return;
      }

      setIsLoadingResources(true);
      setLoadError("");

      const [resourcesResult, reservationsResult] = await Promise.allSettled([
        fetchBookingResources(organizationId),
        fetchMyReservations(),
      ]);

      if (!isMounted) return;

      if (resourcesResult.status === "fulfilled") {
        setDevices(resourcesResult.value.devices);
        setPolicies(resourcesResult.value.policies);
      } else {
        setLoadError(getErrorMessage(resourcesResult.reason));
      }

      // خطای رزروهای شخصی فقط در محاسبه‌ی سهمیه‌ی روزانه اثر دارد و مانع رزرو نمی‌شود.
      if (reservationsResult.status === "fulfilled") {
        setMyReservations(reservationsResult.value);
      }

      setIsLoadingResources(false);
    }

    void loadResources();

    return () => {
      isMounted = false;
    };
  }, [organizationId]);

  const activeDevices = useMemo(
    () => devices.filter((device) => device.is_active),
    [devices]
  );

  const washingDevices = useMemo(
    () =>
      activeDevices.filter(
        (device) => toServiceType(device.resource_type) === "washing_machine"
      ),
    [activeDevices]
  );

  const vacuumDevices = useMemo(
    () =>
      activeDevices.filter(
        (device) => toServiceType(device.resource_type) === "vacuum_cleaner"
      ),
    [activeDevices]
  );

  // محل‌های معتبر جاروبرقی مستقیماً از فهرست دستگاه‌های بک‌اند ساخته می‌شود.
  const vacuumLocations = useMemo(() => {
    const locations = vacuumDevices
      .map((device) => device.location)
      .filter((location): location is string => Boolean(location));

    return Array.from(new Set(locations));
  }, [vacuumDevices]);

  // پیش‌فرض محل جاروبرقی: مقدار پروفایل اگر معتبر باشد، وگرنه اولین محل سرور.
  useEffect(() => {
    if (service !== "vacuum_cleaner") return;
    if (vacuumLocations.length === 0) return;

    setUnitValue((current) => {
      if (current && vacuumLocations.includes(current)) return current;
      return vacuumLocations[0];
    });
  }, [service, vacuumLocations]);

  const policy = service ? findPolicy(policies, service) : null;

  // دستگاه انتخاب‌شده: ماشین از فهرست ماشین‌ها و جاروبرقی از محل انتخاب‌شده.
  const selectedDeviceId = useMemo(() => {
    if (service === "washing_machine") {
      return machineId ? Number(machineId) : null;
    }

    if (service === "vacuum_cleaner") {
      if (vacuumLocations.length > 0) {
        const matched = vacuumDevices.find(
          (device) => device.location === unitValue
        );
        return matched ? matched.id : null;
      }

      // اگر بک‌اند برای خوابگاه فقط یک جاروبرقی بدون محل برگرداند، همان انتخاب می‌شود.
      return vacuumDevices[0]?.id ?? null;
    }

    return null;
  }, [service, machineId, vacuumLocations, vacuumDevices, unitValue]);

  const selectedDateObj = date
    ? new DateObject({
        date: new Date(`${date}T12:00:00`),
        calendar: persian,
        locale: persian_fa,
      })
    : null;

  // تعداد رزروهای فعال کاربر از همین نوع در تاریخ انتخاب‌شده (از بک‌اند).
  const dailyCount = useMemo(() => {
    if (!service || !date) return 0;

    return myReservations.filter(
      (reservation) =>
        reservation.status === "reserved" &&
        reservation.service_type === service &&
        reservation.start_datetime &&
        toDateKey(reservation.start_datetime) === date
    ).length;
  }, [myReservations, service, date]);

  const maxDaily = policy?.max_daily_reservations ?? 1;

  const reachedDailyLimit = Boolean(service && date) && dailyCount >= maxDaily;

  // پنجره‌ی رزرو از سیاست بک‌اند خوانده می‌شود (پیش‌فرض قرارداد: ۳ روز).
  const bookingOpenDay = policy?.booking_open_day ?? 3;

  const step1Ready =
    service === "washing_machine"
      ? Boolean(machineId)
      : service === "vacuum_cleaner"
        ? selectedDeviceId !== null
        : false;

  const canSubmit =
    step1Ready &&
    Boolean(date) &&
    Boolean(timeSlotId) &&
    !reachedDailyLimit &&
    !isSubmitting;

  // با تغییر دستگاه یا تاریخ، سانس‌ها از بک‌اند خوانده می‌شوند.
  useEffect(() => {
    if (!organizationId || !selectedDeviceId || !date) {
      setSlots([]);
      setSlotsError("");
      return;
    }

    const controller = new AbortController();
    let isMounted = true;

    async function loadSlots() {
      setIsLoadingSlots(true);
      setSlotsError("");
      setSlots([]);
      setTimeSlotId("");

      try {
        const list = await fetchDeviceSlots(
          organizationId as number,
          selectedDeviceId as number,
          date,
          controller.signal
        );

        if (isMounted) setSlots(list);
      } catch (error) {
        // لغو درخواست قبلی خطا نیست و نباید به کاربر نمایش داده شود.
        if (controller.signal.aborted) return;
        if (isMounted) setSlotsError(getErrorMessage(error));
      } finally {
        if (isMounted) setIsLoadingSlots(false);
      }
    }

    void loadSlots();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [organizationId, selectedDeviceId, date]);

  /** انتخاب خدمت: پاک کردن انتخاب‌های وابسته به خدمت قبلی. */
  function handleServiceSelect(value: ServiceType) {
    setService(value);
    setMachineId("");
    setDate("");
    setTimeSlotId("");
    setSlots([]);
    setSubmitError("");
  }

  /** تغییر تاریخ: انتخاب ساعت پاک می‌شود تا سانس روز قبل ثبت نشود. */
  function handleDateChange(value: DateObject | DateObject[] | null) {
    const picked = Array.isArray(value) ? value[0] : value;
    setDate(picked ? toLocalISO(picked.toDate()) : "");
    setTimeSlotId("");
    setSubmitError("");
  }

  function handleNextStep() {
    if (!step1Ready) return;
    setMobileStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handlePrevStep() {
    setMobileStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * ثبت نهایی رزرو.
   * شناسه سانس انتخاب‌شده به بک‌اند فرستاده می‌شود؛ هویت دانشجو از توکن خوانده
   * می‌شود و مرجع نهایی آزاد بودن سانس، پاسخ سرور است.
   */
  async function handleSubmit() {
    if (!canSubmit || !timeSlotId) return;

    setSubmitError("");
    setIsSubmitting(true);

    try {
      await createReservation(Number(timeSlotId));
      setIsSuccessful(true);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  const showMobileStep1 = isMobile && mobileStep === 1;
  const showMobileStep2 = isMobile && mobileStep === 2;

  // صفحه موفقیت پس از ثبت واقعی رزرو.
  if (isSuccessful) {
    return (
      <main className="student-form-page" dir="rtl">
        <section className="form-success">
          <div className="success-icon">✓</div>
          <h1>رزرو شما ثبت شد</h1>
          <p>سانس انتخاب‌شده برای شما رزرو شد و در بخش رزروها قابل مشاهده است.</p>
          <button
            type="button"
            className="primary-form-button"
            onClick={() => navigate("/dashboard", { replace: true })}
          >
            بازگشت به داشبورد
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="student-form-page" dir="rtl">
      <div className="student-form-container">
        <div className="student-form-top-bar">
          <button
            type="button"
            className="form-back-button"
            onClick={() => navigate("/dashboard")}
          >
            <span>&gt;</span>
            بازگشت
          </button>
        </div>

        {isMobile && (
          <div className="fault-progress" aria-label={`مرحله ${mobileStep} از ۲`}>
            <div className="fault-progress-label">
              <span>مرحله {mobileStep} از ۲</span>
              <span>
                {mobileStep === 1 ? "انتخاب خدمت" : "انتخاب روز و ساعت"}
              </span>
            </div>
            <div className="fault-progress-track">
              <span className={mobileStep === 2 ? "completed" : ""} />
            </div>
          </div>
        )}

        <form
          className="student-form-card"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          {(showMobileStep1 || !isMobile) && (
            <div className="desktop-top-block">
              <h2>رزرو امکانات</h2>

              <div className="service-options">
                {services.map((item) => {
                  const selected = service === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={`service-option ${selected ? "selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => handleServiceSelect(item.value)}
                    >
                      <span className="service-option-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                      <strong>{item.label}</strong>
                      <span className="service-option-check" aria-hidden="true">
                        {selected ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isLoadingResources && (
                <div className="category-guidance">
                  <strong>در حال دریافت اطلاعات رزرو از سرور...</strong>
                </div>
              )}

              {loadError && (
                <p className="form-error" role="alert">
                  {loadError}
                </p>
              )}

              {service === "washing_machine" && (
                <div className="form-field">
                  <label htmlFor="booking-machine">ماشین</label>
                  <select
                    id="booking-machine"
                    value={machineId}
                    onChange={(e) => {
                      setMachineId(e.target.value);
                      setSubmitError("");
                    }}
                  >
                    <option value="">انتخاب ماشین</option>
                    {washingDevices.map((device) => (
                      <option key={device.id} value={device.id}>
                        {device.name}
                      </option>
                    ))}
                  </select>

                  {!isLoadingResources && washingDevices.length === 0 && (
                    <p className="form-error" role="alert">
                      ماشین لباس‌شویی فعالی برای این خوابگاه تعریف نشده است.
                    </p>
                  )}
                </div>
              )}

              {service === "vacuum_cleaner" && vacuumLocations.length > 0 && (
                <div className="form-field">
                  <label htmlFor="booking-unit">{unitLabel}</label>
                  <select
                    id="booking-unit"
                    value={unitValue}
                    onChange={(e) => {
                      setUnitValue(e.target.value);
                      setSubmitError("");
                    }}
                  >
                    <option value="">انتخاب {unitLabel}</option>
                    {vacuumLocations.map((location) => (
                      <option key={location} value={location}>
                        {location}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {service === "vacuum_cleaner" &&
                !isLoadingResources &&
                vacuumDevices.length === 0 && (
                  <p className="form-error" role="alert">
                    جاروبرقی فعالی برای این خوابگاه تعریف نشده است.
                  </p>
                )}

              {showMobileStep1 && (
                <div className="form-actions-bar">
                  <button
                    type="button"
                    className="primary-form-button"
                    disabled={!step1Ready}
                    onClick={handleNextStep}
                  >
                    ادامه
                  </button>
                </div>
              )}
            </div>
          )}

          {(showMobileStep2 || (!isMobile && Boolean(service))) && (
            <>
              {showMobileStep2 && (
                <div className="selected-category-summary">
                  <strong>
                    {service ? serviceTypeLabel(service) : ""}
                    {service === "washing_machine" && machineId
                      ? ` — ${washingDevices.find((m) => m.id === Number(machineId))?.name ?? ""}`
                      : ""}
                    {service === "vacuum_cleaner" && selectedDeviceId !== null
                      ? vacuumLocations.length > 0
                        ? ` — ${unitLabel} ${unitValue}`
                        : ` — ${vacuumDevices[0]?.name ?? ""}`
                      : ""}
                  </strong>
                  <button type="button" onClick={handlePrevStep}>
                    تغییر
                  </button>
                </div>
              )}

              <div className="form-row-aligned">
                <div className="form-field">
                  <label htmlFor="booking-date">تاریخ</label>
                  <DatePicker
                    id="booking-date"
                    value={selectedDateObj}
                    onChange={handleDateChange}
                    calendar={persian}
                    locale={persian_fa}
                    minDate={getPersianToday()}
                    maxDate={getPersianMaxDate(bookingOpenDay)}
                    format="YYYY/MM/DD"
                    calendarPosition="bottom-right"
                    placeholder="انتخاب روز"
                    editable={false}
                    inputClass="booking-date-input"
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="booking-time">ساعت</label>
                  <select
                    id="booking-time"
                    value={timeSlotId}
                    disabled={!date || isLoadingSlots || slots.length === 0}
                    onChange={(e) => {
                      setTimeSlotId(e.target.value);
                      setSubmitError("");
                    }}
                  >
                    <option value="">
                      {!date
                        ? "ابتدا تاریخ را انتخاب کنید"
                        : isLoadingSlots
                          ? "در حال دریافت ساعات..."
                          : slots.length === 0
                            ? "سانسی موجود نیست"
                            : "انتخاب ساعت"}
                    </option>
                    {slots.map((slot) => (
                      <option
                        key={slot.id}
                        value={slot.id}
                        disabled={!slot.is_available}
                      >
                        {formatTimeFa(slot.start_datetime)} تا{" "}
                        {formatTimeFa(slot.end_datetime)}
                        {slot.is_available ? "" : " (اشغال)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {slotsError && (
                <p className="form-error" role="alert">
                  {slotsError}
                </p>
              )}

              {service && date && !reachedDailyLimit && (
                <div className="category-guidance">
                  <strong>رزرو این روز:</strong>
                  <p>
                    {dailyCount} از {maxDaily} نوبت در {formatJalaliShort(date)}{" "}
                    ثبت شده است.
                  </p>
                </div>
              )}

              {reachedDailyLimit && (
                <p className="form-error" role="alert">
                  در {formatJalaliShort(date)} حداکثر {maxDaily} رزرو{" "}
                  {service ? serviceTypeLabel(service) : ""} مجاز است.
                </p>
              )}

              {submitError && (
                <p className="form-error" role="alert">
                  {submitError}
                </p>
              )}

              <div className="form-actions-bar form-actions-center">
                <button
                  type="submit"
                  className="primary-form-button"
                  disabled={!canSubmit}
                >
                  {isSubmitting ? "در حال ثبت رزرو..." : "ثبت رزرو"}
                </button>

                {showMobileStep2 && (
                  <button
                    type="button"
                    className="secondary-form-button"
                    onClick={handlePrevStep}
                  >
                    بازگشت به مرحله ۱
                  </button>
                )}
              </div>
            </>
          )}
        </form>
      </div>
    </main>
  );
}

export default NewBookingPage;
