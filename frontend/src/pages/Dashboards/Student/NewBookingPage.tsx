import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import RawDatePicker, { DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";

import { mockBookings } from "./data/mockData";
import type { ServiceType } from "./types";
import {
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";

import "./StudentFormPages.css";

const DatePicker =
  (RawDatePicker as unknown as { default?: typeof RawDatePicker }).default ??
  RawDatePicker;

const MAX_WASHING_PER_DAY = 2;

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

const services: {
  value: ServiceType;
  label: string;
  icon: ReactNode;
}[] = [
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

const washingMachines = [
  { value: "1", label: "ماشین ۱" },
  { value: "2", label: "ماشین ۲" },
  { value: "3", label: "ماشین ۳" },
];

const timeSlots = [
  "۰۸:۰۰ تا ۰۸:۴۵",
  "۰۸:۴۵ تا ۰۹:۳۰",
  "۰۹:۳۰ تا ۱۰:۱۵",
  "۱۰:۱۵ تا ۱۱:۰۰",
  "۱۱:۰۰ تا ۱۱:۴۵",
  "۱۱:۴۵ تا ۱۲:۳۰",
];

interface StudentProfile {
  dormitory_name?: string;
  organization_name?: string;
  building?: string | number;
  block?: string | number;
  floor?: string | number;
  floor_number?: string | number;
  room_number?: string;
}

function toLocalISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPersianToday(): DateObject {
  return new DateObject({
    calendar: persian,
    locale: persian_fa,
  }).set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
}

function getPersianMaxDate(): DateObject {
  return getPersianToday().add(7, "days");
}

function formatJalaliShort(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    day: "numeric",
    month: "long",
  }).format(dt);
}

function NewBookingPage() {
  const navigate = useNavigate();
  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const profile = session?.user?.profile as StudentProfile | undefined;

  const dormName =
    profile?.dormitory_name ??
    profile?.organization_name ??
    organization?.organization_name ??
    "";

  const isReyhaneh = dormName.includes("ریحانه");
  const isAminian = dormName.includes("امینیان");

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
  const [machine, setMachine] = useState("");
  const [unitValue, setUnitValue] = useState(initialUnit);
  const [date, setDate] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [showNotice, setShowNotice] = useState(false);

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

  const selectedDateObj = date
    ? new DateObject({
        date: new Date(`${date}T12:00:00`),
        calendar: persian,
        locale: persian_fa,
      })
    : null;

  const washingCountOnDay =
    service === "washing_machine" && date
      ? mockBookings.filter(
          (b) =>
            b.status !== "cancelled" &&
            b.serviceType === "washing_machine" &&
            b.date === date
        ).length
      : 0;

  const reachedWashingDayLimit =
    service === "washing_machine" &&
    Boolean(date) &&
    washingCountOnDay >= MAX_WASHING_PER_DAY;

  const step1Ready =
    service === "washing_machine"
      ? Boolean(machine)
      : service === "vacuum_cleaner"
        ? Boolean(unitValue.trim())
        : false;

  const canSubmit =
    step1Ready && Boolean(date) && Boolean(timeSlot) && !reachedWashingDayLimit;

  function handleServiceSelect(value: ServiceType) {
    setService(value);
    setMachine("");
    setDate("");
    setTimeSlot("");
    setShowNotice(false);
  }

  function handleDateChange(value: DateObject | DateObject[] | null) {
    const picked = Array.isArray(value) ? value[0] : value;
    setDate(picked ? toLocalISO(picked.toDate()) : "");
    setShowNotice(false);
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

  function handleSubmit() {
    if (!canSubmit) return;
    setShowNotice(true);
  }

  const showMobileStep1 = isMobile && mobileStep === 1;
  const showMobileStep2 = isMobile && mobileStep === 2;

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
              <span>{mobileStep === 1 ? "انتخاب خدمت" : "انتخاب روز و ساعت"}</span>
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
            handleSubmit();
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

              {service === "washing_machine" && (
                <div className="form-field">
                  <label htmlFor="booking-machine">ماشین</label>
                  <select
                    id="booking-machine"
                    value={machine}
                    onChange={(e) => {
                      setMachine(e.target.value);
                      setShowNotice(false);
                    }}
                  >
                    <option value="">انتخاب ماشین</option>
                    {washingMachines.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {service === "vacuum_cleaner" && (
                <div className="form-field">
                  <label htmlFor="booking-unit">{unitLabel}</label>
                  <input
                    id="booking-unit"
                    type="text"
                    placeholder={
                      isReyhaneh
                        ? "مثلاً ۲"
                        : isAminian
                          ? "مثلاً A"
                          : "شماره طبقه یا بلوک"
                    }
                    value={unitValue}
                    readOnly={Boolean(initialUnit)}
                    onChange={(e) => {
                      setUnitValue(e.target.value);
                      setShowNotice(false);
                    }}
                  />
                </div>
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
                    {services.find((s) => s.value === service)?.label}
                    {service === "washing_machine" && machine
                      ? ` — ${washingMachines.find((m) => m.value === machine)?.label}`
                      : ""}
                    {service === "vacuum_cleaner" && unitValue
                      ? ` — ${unitLabel} ${unitValue}`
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
                    maxDate={getPersianMaxDate()}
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
                    value={timeSlot}
                    onChange={(e) => {
                      setTimeSlot(e.target.value);
                      setShowNotice(false);
                    }}
                  >
                    <option value="">انتخاب ساعت</option>
                    {timeSlots.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {service === "washing_machine" && date && !reachedWashingDayLimit && (
                <div className="category-guidance">
                  <strong>رزرو این روز:</strong>
                  <p>
                    {washingCountOnDay} از {MAX_WASHING_PER_DAY} نوبت در{" "}
                    {formatJalaliShort(date)} ثبت شده است.
                  </p>
                </div>
              )}

              {reachedWashingDayLimit && (
                <p className="form-error" role="alert">
                  در {formatJalaliShort(date)} حداکثر ۲ رزرو ماشین لباس‌شویی مجاز است.
                </p>
              )}

              <div className="form-actions-bar form-actions-center">
                <button
                  type="submit"
                  className="primary-form-button"
                  disabled={!canSubmit}
                >
                  ثبت رزرو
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

          {showNotice && (
            <div className="booking-mock-notice" role="status">
              <strong>رزرو هنوز ثبت نشده است.</strong>
              <p>API رزرو در بک‌اند هنوز فعال نشده است.</p>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}

export default NewBookingPage;