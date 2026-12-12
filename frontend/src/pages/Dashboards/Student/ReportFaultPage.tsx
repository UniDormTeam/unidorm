import { useEffect, useRef, useState } from "react";
import type { FormEvent, ChangeEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import {
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";
import { createMaintenanceRequest } from "../../../services/maintenanceService";
import { getErrorMessage } from "../../../services/http";

import type { FaultCategory } from "../../../types/maintenance";

import "./StudentFormPages.css";

type FaultType =
  | "refrigerator"
  | "vacuum"
  | "washing_machine"
  | "facilities"
  | "internet"
  | "other";

interface FaultOption {
  value: FaultType;
  label: string;
  icon: ReactNode;
  backendCategory: FaultCategory;
}

function renderCategoryIcon(type: FaultType): ReactNode {
  switch (type) {
    case "refrigerator":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
          <line x1="6" y1="9.5" x2="18" y2="9.5" />
          <line x1="9.5" y1="5.5" x2="9.5" y2="7.5" />
          <line x1="9.5" y1="12" x2="9.5" y2="15" />
        </svg>
      );
    case "vacuum":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.5" cy="17.5" r="3.5" />
          <circle cx="9.5" cy="17.5" r="1.2" />
          <path d="M12.5 16.5L17.5 4.5" />
          <path d="M15.8 4.5h3.2" />
          <path d="M6 17.5H3.5v-2" />
        </svg>
      );
    case "washing_machine":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3.5" y="2.5" width="17" height="19" rx="2.5" />
          <line x1="3.5" y1="7.5" x2="20.5" y2="7.5" />
          <circle cx="7.5" cy="5" r="0.8" fill="currentColor" />
          <circle cx="10.5" cy="5" r="0.8" fill="currentColor" />
          <circle cx="12" cy="14.5" r="4.2" />
        </svg>
      );
    case "facilities":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5.5 9.5V20.5h13V9.5" />
          <path d="M10 20.5v-5h4v5" />
        </svg>
      );
    case "internet":
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <line x1="3.5" y1="12" x2="20.5" y2="12" />
        </svg>
      );
    case "other":
    default:
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
          <circle cx="16.75" cy="16.75" r="3" />
        </svg>
      );
  }
}

// نگاشت گزینه‌های صفحه به دسته‌های بک‌اند:
// خرابی خود دستگاه‌ها (یخچال، جاروبرقی، ماشین لباس‌شویی) جزو دسته «تعمیرات» است
// و فقط خرابی ساختمان به «تأسیسات»، شبکه به «اینترنت» و بقیه به «متفرقه» می‌رود.
const categoryOptions: FaultOption[] = [
  { value: "refrigerator", label: "یخچال", icon: renderCategoryIcon("refrigerator"), backendCategory: "repairs" },
  { value: "vacuum", label: "جاروبرقی", icon: renderCategoryIcon("vacuum"), backendCategory: "repairs" },
  { value: "washing_machine", label: "ماشین لباس‌شویی", icon: renderCategoryIcon("washing_machine"), backendCategory: "repairs" },
  { value: "facilities", label:"تأسیسات(لوله‌کشی، برق، روشنایی، سقف و..)", icon: renderCategoryIcon("facilities"), backendCategory: "facilities" },
  { value: "internet", label: "اینترنت", icon: renderCategoryIcon("internet"), backendCategory: "internet" },
  { value: "other", label: "متفرقه", icon: renderCategoryIcon("other"), backendCategory: "other" },
];

function ReportFaultPage() {
  const navigate = useNavigate();
  const imageInputRef = useRef<HTMLInputElement>(null);

  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const profile = session?.user.profile;

  const initialRoomNumber =
    profile && "room_number" in profile
      ? profile.room_number
      : organization?.room_number ?? "";

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedFaultType, setSelectedFaultType] = useState<FaultType | "">("");
  const [roomNumber, setRoomNumber] = useState(initialRoomNumber);
  const [image, setImage] = useState<File | null>(null);

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccessful, setIsSuccessful] = useState(false);

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 600px)").matches
  );
  const [mobileStep, setMobileStep] = useState<1 | 2>(1);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 600px)");

    function handleScreenChange(event: MediaQueryListEvent) {
      setIsMobile((prev) => {
        if (prev !== event.matches) {
          setMobileStep(1);
        }
        return event.matches;
      });
    }

    mediaQuery.addEventListener("change", handleScreenChange);
    return () => mediaQuery.removeEventListener("change", handleScreenChange);
  }, []);

  const selectedOption = categoryOptions.find(
    (option) => option.value === selectedFaultType
  );

  function handleCategorySelect(value: FaultType) {
    setSelectedFaultType(value);
    setError("");
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) {
      setImage(null);
      return;
    }

    if (!selectedFile.type.startsWith("image/")) {
      setError("لطفاً یک فایل تصویری انتخاب کنید.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setError("حجم تصویر نباید بیشتر از ۵ مگابایت باشد.");
      event.target.value = "";
      return;
    }

    setError("");
    setImage(selectedFile);
  }

  function handleContinue() {
    setError("");
    if (!selectedFaultType) {
      setError("لطفاً نوع خرابی را انتخاب کنید.");
      return;
    }
    setMobileStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleBackToCategories() {
    setError("");
    setMobileStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;

    setError("");

    if (!session) {
      setError("نشست شما معتبر نیست. لطفاً دوباره وارد شوید.");
      return;
    }

    if (!organization) {
      setError("برای حساب شما سازمانی ثبت نشده است.");
      return;
    }

    if (!session.capabilities.can_report_faults) {
      setError("حساب شما اجازه ثبت درخواست خرابی ندارد.");
      return;
    }

    if (!selectedOption) {
      setError("لطفاً نوع خرابی را انتخاب کنید.");
      if (isMobile) setMobileStep(1);
      return;
    }

    if (title.trim().length < 3) {
      setError("عنوان درخواست باید حداقل ۳ حرف داشته باشد.");
      return;
    }

    if (description.trim().length < 5) {
      setError("لطفاً توضیحات بیشتری وارد کنید.");
      return;
    }

    setIsLoading(true);

    try {
      await createMaintenanceRequest(organization.organization_id, {
        title: title.trim(),
        description: description.trim(),
        category: selectedOption.backendCategory,
        room_number: roomNumber.trim(),
        image,
      });

      setIsSuccessful(true);
    } catch (err) {
      // پیام خطای بک‌اند (اعتبارسنجی/دسترسی) یا پیام قطع ارتباط نمایش داده می‌شود.
      setError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }

  if (isSuccessful) {
    return (
      <main className="student-form-page" dir="rtl">
        <section className="form-success">
          <div className="success-icon">✓</div>
          <h1>درخواست شما ثبت شد</h1>
          <p>درخواست خرابی با موفقیت برای مسئول مربوطه ارسال شد.</p>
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

  const showMobileCategoryStep = isMobile && mobileStep === 1;
  const showMobileDetailsStep = isMobile && mobileStep === 2;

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
                {mobileStep === 1 ? "انتخاب نوع خرابی" : "توضیحات درخواست"}
              </span>
            </div>

            <div className="fault-progress-track">
              <span className={mobileStep === 2 ? "completed" : ""} />
            </div>
          </div>
        )}

        <form className="student-form-card" onSubmit={handleSubmit}>
          {showMobileCategoryStep && (
            <section className="fault-category-section">
              <h2>چه چیزی خراب شده؟</h2>

              <div className="fault-category-grid">
                {categoryOptions.map((option) => {
                  const isSelected = selectedFaultType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      className={`fault-category-option ${
                        isSelected ? "selected" : ""
                      }`}
                      aria-pressed={isSelected}
                      onClick={() => handleCategorySelect(option.value)}
                    >
                      <span className="fault-category-icon" aria-hidden="true">
                        {option.icon}
                      </span>
                      <span className="fault-category-content">
                        <strong>{option.label}</strong>
                      </span>
                      <span className="fault-category-check" aria-hidden="true">
                        {isSelected ? "✓" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedFaultType === "facilities" && (
                <div className="category-guidance">
                  <strong>تأسیسات و ساختمان:</strong>
                  <p>لوله‌کشی، برق، روشنایی، سقف، دیوار، در و پنجره.</p>
                </div>
              )}

              {selectedFaultType === "other" && (
                <div className="category-guidance">
                  <strong>متفرقه:</strong>
                  <p>درخواست‌های متفرقه ابتدا توسط سرپرست خوابگاه بررسی و به مسئول مربوطه ارجاع می‌شوند؛ بنابراین ممکن است رسیدگی به آن‌ها بیشتر زمان ببرد.
                  </p>
                </div>
              )}

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <button
                type="button"
                className="primary-form-button fault-continue-button"
                disabled={!selectedFaultType}
                onClick={handleContinue}
              >
                ادامه
              </button>
            </section>
          )}

          {showMobileDetailsStep && (
            <section className="fault-details-section">
              {selectedOption && (
                <div className="selected-category-summary">
                  <span className="summary-icon" aria-hidden="true">
                    {selectedOption.icon}
                  </span>
                  <strong>{selectedOption.label}</strong>
                  <button type="button" onClick={handleBackToCategories}>
                    تغییر
                  </button>
                </div>
              )}

              <div className="form-field">
                <label htmlFor="fault-title">عنوان درخواست</label>
                <input
                  id="fault-title"
                  type="text"
                  placeholder="مثلاً خرابی چراغ اتاق"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (error) setError("");
                  }}
                  maxLength={150}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="fault-room">شماره اتاق</label>
                <input
                  id="fault-room"
                  type="text"
                  placeholder="شماره اتاق"
                  value={roomNumber}
                  onChange={(event) => {
                    setRoomNumber(event.target.value);
                    if (error) setError("");
                  }}
                />
              </div>

              <div className="form-field">
                <label htmlFor="fault-description">شرح مشکل</label>
                <textarea
                  id="fault-description"
                  placeholder="جزئیات مشکل را بنویسید..."
                  value={description}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    if (error) setError("");
                  }}
                  rows={3}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="fault-image">تصویر (اختیاری)</label>
                <label className="image-upload-box" htmlFor="fault-image">
                  <span>+</span>
                  <strong>{image ? image.name : "انتخاب تصویر"}</strong>
                  <small>حداکثر ۵ مگابایت</small>
                </label>

                <input
                  ref={imageInputRef}
                  id="fault-image"
                  className="visually-hidden-input"
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                />

                {image && (
                  <button
                    type="button"
                    className="remove-image-button"
                    onClick={() => {
                      setImage(null);
                      if (imageInputRef.current) {
                        imageInputRef.current.value = "";
                      }
                    }}
                  >
                    حذف تصویر
                  </button>
                )}
              </div>

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <div className="form-actions-bar">
                <button
                  type="button"
                  className="secondary-form-button"
                  onClick={handleBackToCategories}
                >
                  بازگشت به مرحله ۱
                </button>

                <button
                  type="submit"
                  className="primary-form-button"
                  disabled={isLoading}
                >
                  {isLoading ? "در حال ارسال..." : "ثبت درخواست خرابی"}
                </button>
              </div>
            </section>
          )}

          {!isMobile && (
            <section className="fault-details-section">
              <div className="desktop-top-block">
                <h2>چه چیزی خراب شده؟</h2>
                <div className="fault-category-grid">
                  {categoryOptions.map((option) => {
                    const isSelected = selectedFaultType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={`fault-category-option ${
                          isSelected ? "selected" : ""
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => handleCategorySelect(option.value)}
                      >
                        <span className="fault-category-icon" aria-hidden="true">
                          {option.icon}
                        </span>
                        <span className="fault-category-content">
                          <strong>{option.label}</strong>
                        </span>
                        <span className="fault-category-check" aria-hidden="true">
                          {isSelected ? "✓" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedFaultType === "facilities" && (
                  <div className="category-guidance">
                    <strong>تأسیسات و ساختمان:</strong>
                    <p>لوله‌کشی، برق، روشنایی، سقف، دیوار، در و پنجره.</p>
                  </div>
                )}

                {selectedFaultType === "other" && (
                  <div className="category-guidance">
                    <strong>متفرقه:</strong>
                    <p>
                      درخواست‌های متفرقه ابتدا توسط سرپرست خوابگاه بررسی و به
                      مسئول مربوطه ارجاع می‌شوند؛ بنابراین ممکن است رسیدگی به
                      آن‌ها بیشتر زمان ببرد.
                    </p>
                  </div>
                )}
              </div>

              <div className="form-row-aligned">
                <div className="form-field">
                  <label htmlFor="fault-title">عنوان درخواست</label>
                  <input
                    id="fault-title"
                    type="text"
                    placeholder="مثلاً خرابی چراغ اتاق"
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      if (error) setError("");
                    }}
                    maxLength={150}
                    required
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="fault-room">شماره اتاق</label>
                  <input
                    id="fault-room"
                    type="text"
                    placeholder="شماره اتاق"
                    value={roomNumber}
                    onChange={(event) => {
                      setRoomNumber(event.target.value);
                      if (error) setError("");
                    }}
                  />
                </div>
              </div>

              <div className="form-row-aligned">
                <div className="form-field">
                  <label htmlFor="fault-description">شرح مشکل</label>
                  <textarea
                    id="fault-description"
                    placeholder="جزئیات مشکل را بنویسید..."
                    value={description}
                    onChange={(event) => {
                      setDescription(event.target.value);
                      if (error) setError("");
                    }}
                    rows={3}
                    required
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="fault-image">تصویر (اختیاری)</label>
                  <label className="image-upload-box" htmlFor="fault-image">
                    <span>+</span>
                    <strong>{image ? image.name : "انتخاب تصویر"}</strong>
                    <small>حداکثر ۵ مگابایت</small>
                  </label>

                  <input
                    ref={imageInputRef}
                    id="fault-image"
                    className="visually-hidden-input"
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                  />

                  {image && (
                    <button
                      type="button"
                      className="remove-image-button"
                      onClick={() => {
                        setImage(null);
                        if (imageInputRef.current) {
                          imageInputRef.current.value = "";
                        }
                      }}
                    >
                      حذف تصویر
                    </button>
                  )}
                </div>
              </div>

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}

              <div className="form-actions-bar form-actions-center">
                <button
                  type="submit"
                  className="primary-form-button"
                  disabled={isLoading}
                >
                  {isLoading ? "در حال ارسال..." : "ثبت درخواست خرابی"}
                </button>
              </div>
            </section>
          )}
        </form>
      </div>
    </main>
  );
}

export default ReportFaultPage;