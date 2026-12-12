import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Home,
  Image as ImageIcon,
  LogOut,
  Megaphone,
  Trash2,
  UserCheck,
  UserRound,
  Wrench,
  X,
} from "lucide-react";

import {
  clearAuthSession,
  getAuthSession,
  getDefaultOrganization,
} from "../../../services/authSession";
import {
  createOrganizationAnnouncement,
  createStaffAssignment,
  deactivateStaffAssignment,
  deleteOrganizationAnnouncement,
  fetchDeviceSlotsByDate,
  fetchOrganizationAnnouncements,
  fetchOrganizationRequests,
  fetchOrganizationResources,
  fetchOrganizationStudentMembers,
  fetchStaffAssignments,
  resolveOrganizationRequest,
  SupervisorApiError,
} from "../../../services/supervisorService";
import type {
  DeviceSlotItem,
  DormAnnouncementItem,
  DormResourceDevice,
  DormResourcePolicy,
  OrganizationMemberOption,
  StaffAssignmentRecord,
  SupervisorFaultRequest,
  SupervisorRequestCategory,
} from "../../../types/supervisor";
import "./SupervisorDashboard.css";

type SupervisorTab = "home" | "requests" | "access" | "announcements";

const CATEGORY_LABELS: Record<SupervisorRequestCategory, string> = {
  repairs: "تعمیرات",
  facilities: "تأسیسات",
  internet: "اینترنت",
  other: "سایر",
};

function getReadableError(error: unknown, fallback: string): string {
  if (error instanceof SupervisorApiError) return error.message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getUserInitials(fullName?: string): string {
  if (!fullName) return "س";
  const parts = fullName.trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]).join(" ");
}

export default function SupervisorDashboard() {
  const navigate = useNavigate();
  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const organizationId = organization?.organization_id;

  const dormName =
    organization?.organization_name ??
    (session?.user?.profile && "dormitory_name" in session.user.profile
      ? String(session.user.profile.dormitory_name ?? "")
      : "");

  const isAminian = dormName.includes("امینیان");
  const isReyhaneh = dormName.includes("ریحانه");
  const vacuumUnitFieldLabel = isAminian
    ? "شماره بلوک"
    : isReyhaneh
      ? "شماره طبقه"
      : "شماره بلوک / طبقه";

  const [activeTab, setActiveTab] = useState<SupervisorTab>("home");
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  // درخواست‌ها
  const [requests, setRequests] = useState<SupervisorFaultRequest[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<"all" | SupervisorRequestCategory>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "resolved">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  // دسترسی‌ها، مسئولین و تجهیزات
  const [accessSubTab, setAccessSubTab] = useState<"staff" | "equipment">("staff");
  const [studentMembers, setStudentMembers] = useState<OrganizationMemberOption[]>([]);
  const [studentNumberInput, setStudentNumberInput] = useState("");
  const [selectedMembershipId, setSelectedMembershipId] = useState("");
  const [selectedResourceType, setSelectedResourceType] = useState<1 | 2>(1);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [unitNumberInput, setUnitNumberInput] = useState("");
  const [assignments, setAssignments] = useState<StaffAssignmentRecord[]>([]);
  const [savingAssignment, setSavingAssignment] = useState(false);

  // تجهیزات و سانس‌ها
  const [devices, setDevices] = useState<DormResourceDevice[]>([]);
  const [policies, setPolicies] = useState<DormResourcePolicy[]>([]);
  const [inspectDeviceId, setInspectDeviceId] = useState("");
  const [inspectDate, setInspectDate] = useState(getTodayLocalIso);
  const [deviceSlots, setDeviceSlots] = useState<DeviceSlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // اطلاعیه‌ها
  const [announcements, setAnnouncements] = useState<DormAnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annAudience, setAnnAudience] = useState<"ALL" | "TARGETED">("ALL");
  const [annLocation, setAnnLocation] = useState("");
  const [annPublishAt, setAnnPublishAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [annImage, setAnnImage] = useState<File | null>(null);
  const [creatingAnnouncement, setCreatingAnnouncement] = useState(false);

  // پیام‌ها و وضعیت بارگذاری
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const loadSupervisorData = useCallback(async () => {
    if (!organizationId) {
      setErrorMsg("خوابگاه/سازمان فعال برای حساب سرپرست یافت نشد.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMsg("");

    const results = await Promise.allSettled([
      fetchOrganizationRequests(organizationId),
      fetchOrganizationStudentMembers(organizationId),
      fetchOrganizationResources(organizationId),
      fetchStaffAssignments(organizationId),
      fetchOrganizationAnnouncements(organizationId),
    ]);

    const errors: string[] = [];

    if (results[0].status === "fulfilled") setRequests(results[0].value);
    else errors.push(getReadableError(results[0].reason, "خطا در دریافت درخواست‌ها"));

    if (results[1].status === "fulfilled") setStudentMembers(results[1].value);
    else errors.push(getReadableError(results[1].reason, "خطا در دریافت لیست دانشجویان"));

    if (results[2].status === "fulfilled") {
      setDevices(results[2].value.devices);
      setPolicies(results[2].value.policies);
      if (results[2].value.devices.length > 0) {
        setInspectDeviceId(String(results[2].value.devices[0].id));
      }
    } else errors.push(getReadableError(results[2].reason, "خطا در دریافت تجهیزات"));

    if (results[3].status === "fulfilled") setAssignments(results[3].value);
    else errors.push(getReadableError(results[3].reason, "خطا در دریافت مسئولین"));

    if (results[4].status === "fulfilled") setAnnouncements(results[4].value);
    else errors.push(getReadableError(results[4].reason, "خطا در دریافت اطلاعیه‌ها"));

    if (errors.length > 0) setErrorMsg(errors[0]);
    setIsLoading(false);
  }, [organizationId]);

  useEffect(() => {
    loadSupervisorData();
  }, [loadSupervisorData]);

  useEffect(() => {
    if (!organizationId || !inspectDeviceId || !inspectDate || activeTab !== "access" || accessSubTab !== "equipment") {
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);

    fetchDeviceSlotsByDate(organizationId, Number(inspectDeviceId), inspectDate)
      .then((slots) => {
        if (!cancelled) setDeviceSlots(slots);
      })
      .catch((err) => {
        if (!cancelled) {
          setDeviceSlots([]);
          setErrorMsg(getReadableError(err, "دریافت سانس‌های تجهیز ناموفق بود."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [organizationId, inspectDeviceId, inspectDate, activeTab, accessSubTab]);

  // تطبیق خودکار شماره دانشجویی واردشده با عضو سازمان
  function handleStudentNumberChange(val: string) {
    setStudentNumberInput(val);
    const trimmed = val.trim();
    if (!trimmed) return;
    const matched = studentMembers.find(
      (m) => (m.student_number ?? "").trim() === trimmed
    );
    if (matched) {
      setSelectedMembershipId(String(matched.id));
    }
  }

  function handleSelectMemberDropdown(memberIdStr: string) {
    setSelectedMembershipId(memberIdStr);
    const found = studentMembers.find((m) => String(m.id) === memberIdStr);
    if (found?.student_number) {
      setStudentNumberInput(found.student_number);
    }
  }

  const vacuumDevices = useMemo(
    () => devices.filter((d) => String(d.resource_type).toLowerCase().includes("vacuum")),
    [devices]
  );

  const visibleRequests = useMemo(() => {
    return requests.filter((r) => {
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (statusFilter === "pending" && r.status === "resolved") return false;
      if (statusFilter === "resolved" && r.status !== "resolved") return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${r.title} ${r.room_number ?? ""} ${r.student_name ?? ""} ${r.student_number ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, categoryFilter, statusFilter, searchQuery]);

  async function handleResolveRequest(requestId: number) {
    if (!organizationId || resolvingId !== null) return;
    setErrorMsg("");
    setSuccessMsg("");
    setResolvingId(requestId);

    try {
      const updated = await resolveOrganizationRequest(organizationId, requestId);
      setRequests((prev) =>
        prev.map((item) =>
          item.id === requestId
            ? {
                ...item,
                ...updated,
                status: "resolved",
                status_display: updated.status_display || "انجام‌شده",
              }
            : item
        )
      );
      setSuccessMsg("درخواست با وضعیت «انجام‌شده» ثبت شد.");
    } catch (error) {
      setErrorMsg(getReadableError(error, "ثبت وضعیت انجام‌شده ناموفق بود."));
    } finally {
      setResolvingId(null);
    }
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || savingAssignment) return;

    let resolvedMembershipId = selectedMembershipId;
    if (!resolvedMembershipId && studentNumberInput.trim()) {
      const matchByNumber = studentMembers.find(
        (m) => (m.student_number ?? "").trim() === studentNumberInput.trim()
      );
      if (matchByNumber) resolvedMembershipId = String(matchByNumber.id);
    }

    if (!resolvedMembershipId) {
      setErrorMsg("شماره دانشجویی معتبر وارد کنید یا دانشجو را از لیست انتخاب کنید.");
      return;
    }

    if (selectedResourceType === 2 && !unitNumberInput.trim()) {
      setErrorMsg(`${vacuumUnitFieldLabel} برای مسئول جاروبرقی الزامی است.`);
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setSavingAssignment(true);

    try {
      const created = await createStaffAssignment(organizationId, {
        membership: Number(resolvedMembershipId),
        resource_type: selectedResourceType,
        device:
          selectedResourceType === 2 && selectedDeviceId
            ? Number(selectedDeviceId)
            : null,
        block_number:
          selectedResourceType === 2 && isAminian ? unitNumberInput.trim() : null,
        floor_number:
          selectedResourceType === 2 && !isAminian ? unitNumberInput.trim() : null,
      });

      const memberObj = studentMembers.find((m) => m.id === Number(resolvedMembershipId));
      const devObj = devices.find((d) => d.id === Number(selectedDeviceId));

      const finalRecord: StaffAssignmentRecord = {
        ...created,
        member_name: created.member_name || memberObj?.full_name || "دانشجو",
        student_number: created.student_number || memberObj?.student_number || studentNumberInput.trim(),
        device_name: selectedResourceType === 2 ? created.device_name || devObj?.name || null : null,
        unit_label:
          selectedResourceType === 2
            ? `${isAminian ? "بلوک" : "طبقه"} ${unitNumberInput.trim()}`
            : "کل خوابگاه",
      };

      setAssignments((prev) => [finalRecord, ...prev]);
      setStudentNumberInput("");
      setSelectedMembershipId("");
      setSelectedDeviceId("");
      setUnitNumberInput("");
      setSuccessMsg("مسئول جدید با موفقیت ثبت شد.");
    } catch (error) {
      setErrorMsg(getReadableError(error, "ثبت مسئول جدید ناموفق بود."));
    } finally {
      setSavingAssignment(false);
    }
  }

  async function handleDeactivateAssignment(assignmentId: number) {
    if (!organizationId) return;
    setErrorMsg("");
    setSuccessMsg("");

    try {
      await deactivateStaffAssignment(organizationId, assignmentId);
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      setSuccessMsg("مسئولیت لغو شد.");
    } catch (error) {
      setErrorMsg(getReadableError(error, "لغو مسئولیت ناموفق بود."));
    }
  }

  async function handleCreateAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || creatingAnnouncement) return;

    if (!annTitle.trim() || !annContent.trim()) {
      setErrorMsg("عنوان و متن اطلاعیه الزامی است.");
      return;
    }

    if (annAudience === "TARGETED" && !annLocation.trim()) {
      setErrorMsg("برای اطلاعیه هدفمند، بلوک یا طبقه را وارد کنید.");
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setCreatingAnnouncement(true);

    try {
      const created = await createOrganizationAnnouncement({
        title: annTitle.trim(),
        content: annContent.trim(),
        organization: organizationId,
        audience_type: annAudience,
        target_location: annAudience === "TARGETED" ? annLocation.trim() : null,
        publish_at: annPublishAt ? new Date(annPublishAt).toISOString() : new Date().toISOString(),
        image: annImage,
      });

      setAnnouncements((prev) => [created, ...prev]);
      setAnnTitle("");
      setAnnContent("");
      setAnnAudience("ALL");
      setAnnLocation("");
      setAnnImage(null);
      setSuccessMsg("اطلاعیه منتشر شد.");
    } catch (error) {
      setErrorMsg(getReadableError(error, "انتشار اطلاعیه ناموفق بود."));
    } finally {
      setCreatingAnnouncement(false);
    }
  }

  async function handleDeleteAnnouncement(announcementId: number) {
    setErrorMsg("");
    setSuccessMsg("");

    try {
      await deleteOrganizationAnnouncement(announcementId);
      setAnnouncements((prev) => prev.filter((item) => item.id !== announcementId));
      setSuccessMsg("اطلاعیه حذف شد.");
    } catch (error) {
      setErrorMsg(getReadableError(error, "حذف اطلاعیه ناموفق بود."));
    }
  }

  function handleLogout() {
    clearAuthSession();
    navigate("/login", { replace: true });
  }

  const pendingRequests = requests.filter((r) => r.status !== "resolved" && r.status !== "cancelled");

  return (
    <div className="sup-v2-page" dir="rtl">
      <header className="sup-v2-header">
        <div className="sup-v2-header-right">
          <button
            type="button"
            className="sup-v2-avatar-btn"
            aria-label="پروفایل سرپرست"
            onClick={() => setIsProfileOpen((v) => !v)}
          >
            {getUserInitials(session?.user?.full_name)}
          </button>

          <button
            type="button"
            className="sup-v2-icon-btn"
            aria-label="درخواست‌های نیازمند رسیدگی"
            onClick={() => setActiveTab("requests")}
          >
            <Bell size={18} />
          </button>

          <div className="sup-v2-title-group">
            <strong>
              {activeTab === "home"
                ? "داشبورد"
                : activeTab === "requests"
                  ? "مدیریت درخواست‌ها"
                  : activeTab === "access"
                    ? "مدیریت دسترسی‌ها و تجهیزات"
                    : "اطلاعیه‌ها"}
            </strong>
            <span>پنل سرپرست • {dormName || "UniDorm"}</span>
          </div>
        </div>

        <button
          type="button"
          className="sup-v2-logout-btn"
          onClick={handleLogout}
        >
          <LogOut size={15} />
          <span>خروج</span>
        </button>

        {isProfileOpen && (
          <div className="sup-v2-profile-popover">
            <div className="sup-v2-profile-top">
              <div>
                <strong>{session?.user?.full_name || "سرپرست خوابگاه"}</strong>
                <span>{session?.user?.role_display || "سرپرست"}</span>
              </div>
              <button
                type="button"
                className="sup-v2-close-btn"
                onClick={() => setIsProfileOpen(false)}
                aria-label="بستن پروفایل"
              >
                <X size={16} />
              </button>
            </div>
            <div className="sup-v2-profile-grid">
              <div>
                <span>خوابگاه</span>
                <strong>{dormName || "ثبت نشده"}</strong>
              </div>
              <div>
                <span>شماره تماس</span>
                <strong>{session?.user?.phone_number || "ثبت نشده"}</strong>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="sup-v2-main">
        {errorMsg && (
          <div className="sup-v2-alert error" role="alert">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg("")} aria-label="بستن">
              <X size={15} />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="sup-v2-alert success" role="status">
            <span>{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg("")} aria-label="بستن">
              <X size={15} />
            </button>
          </div>
        )}

        {isLoading ? (
          <section className="sup-v2-card">
            <p className="sup-v2-empty">در حال بارگذاری اطلاعات...</p>
          </section>
        ) : (
          <>
            {activeTab === "home" && (
              <>
                <section className="sup-v2-greeting-card">
                  <small>پنل مدیریت خوابگاه</small>
                  <h1>سلام، وقت بخیر</h1>
                  <p>به پنل مدیریت خوابگاه خوش آمدید.</p>
                </section>

                <section className="sup-v2-quick-grid">
                  <button
                    type="button"
                    className="sup-v2-quick-card accent"
                    onClick={() => setActiveTab("requests")}
                  >
                    <strong>درخواست‌های خرابی</strong>
                    <span>بررسی، تصویر و ثبت انجام‌شدن</span>
                  </button>

                  <button
                    type="button"
                    className="sup-v2-quick-card"
                    onClick={() => {
                      setAccessSubTab("staff");
                      setActiveTab("access");
                    }}
                  >
                    <strong>مدیریت مسئولان</strong>
                    <span>مسئول لباس‌شویی و جاروبرقی</span>
                  </button>

                  <button
                    type="button"
                    className="sup-v2-quick-card"
                    onClick={() => {
                      setAccessSubTab("equipment");
                      setActiveTab("access");
                    }}
                  >
                    <strong>مدیریت تجهیزات</strong>
                    <span>تجهیزات، سیاست‌ها و سانس‌ها</span>
                  </button>

                  <button
                    type="button"
                    className="sup-v2-quick-card"
                    onClick={() => setActiveTab("announcements")}
                  >
                    <strong>اطلاعیه‌ها</strong>
                    <span>ایجاد اطلاعیه و ارسال تصویر</span>
                  </button>
                </section>

                <section className="sup-v2-card">
                  <div className="sup-v2-card-head">
                    <h2>نیازمند توجه شما</h2>
                    <button type="button" onClick={() => setActiveTab("requests")}>
                      مشاهده همه
                    </button>
                  </div>

                  {pendingRequests.length > 0 ? (
                    <div className="sup-v2-list">
                      {pendingRequests.slice(0, 4).map((req) => (
                        <div key={req.id} className="sup-v2-row">
                          <div className="sup-v2-row-main">
                            <strong>{req.title}</strong>
                            <span>
                              {req.category_display || CATEGORY_LABELS[req.category]}
                              {req.room_number ? ` • اتاق ${req.room_number}` : ""}
                              {req.student_name ? ` • ${req.student_name}` : ""}
                            </span>
                          </div>
                          <div className="sup-v2-row-actions">
                            <span className="sup-v2-pill pending">
                              {req.status_display || "در انتظار رسیدگی"}
                            </span>
                            <button
                              type="button"
                              className="sup-v2-done-btn"
                              disabled={resolvingId === req.id}
                              onClick={() => handleResolveRequest(req.id)}
                            >
                              <CheckCircle2 size={14} />
                              {resolvingId === req.id ? "..." : "انجام شد"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sup-v2-empty">درخواست باز جدیدی وجود ندارد.</p>
                  )}
                </section>
              </>
            )}

            {activeTab === "requests" && (
              <>
                <section className="sup-v2-card">
                  <div className="sup-v2-filters-row">
                    <input
                      type="text"
                      className="sup-v2-input"
                      placeholder="جست‌وجوی عنوان، شماره اتاق یا دانشجو..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />

                    <select
                      className="sup-v2-select"
                      aria-label="فیلتر دسته"
                      value={categoryFilter}
                      onChange={(e) =>
                        setCategoryFilter(e.target.value as "all" | SupervisorRequestCategory)
                      }
                    >
                      <option value="all">همه دسته‌ها</option>
                      <option value="facilities">تأسیسات</option>
                      <option value="internet">اینترنت</option>
                      <option value="repairs">تعمیرات</option>
                      <option value="other">سایر</option>
                    </select>

                    <select
                      className="sup-v2-select"
                      aria-label="فیلتر وضعیت"
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(e.target.value as "all" | "pending" | "resolved")
                      }
                    >
                      <option value="all">همه وضعیت‌ها</option>
                      <option value="pending">در انتظار رسیدگی</option>
                      <option value="resolved">انجام‌شده</option>
                    </select>
                  </div>
                </section>

                <section className="sup-v2-card">
                  <div className="sup-v2-card-head">
                    <h2>درخواست‌های خوابگاه</h2>
                    <span>{visibleRequests.length} مورد</span>
                  </div>

                  {visibleRequests.length > 0 ? (
                    <div className="sup-v2-list">
                      {visibleRequests.map((req) => {
                        const isResolved = req.status === "resolved";
                        return (
                          <div key={req.id} className="sup-v2-row">
                            <div className="sup-v2-row-main">
                              <strong>{req.title}</strong>
                              <span>
                                {req.category_display || CATEGORY_LABELS[req.category]}
                                {req.room_number ? ` • اتاق ${req.room_number}` : ""}
                                {req.student_name ? ` • ${req.student_name}` : ""}
                                {req.student_number ? ` (${req.student_number})` : ""}
                                {req.created_at
                                  ? ` • ${new Date(req.created_at).toLocaleDateString("fa-IR")}`
                                  : ""}
                              </span>
                              {req.description && (
                                <p className="sup-v2-desc">{req.description}</p>
                              )}
                              {req.image_url && (
                                <a
                                  href={req.image_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="sup-v2-img-link"
                                >
                                  <ImageIcon size={13} />
                                  مشاهده تصویر پیوست
                                </a>
                              )}
                            </div>

                            <div className="sup-v2-row-actions">
                              <span className={`sup-v2-pill ${isResolved ? "done" : "pending"}`}>
                                {isResolved ? "انجام‌شده" : req.status_display || "در انتظار رسیدگی"}
                              </span>

                              {!isResolved && (
                                <button
                                  type="button"
                                  className="sup-v2-done-btn"
                                  disabled={resolvingId === req.id}
                                  onClick={() => handleResolveRequest(req.id)}
                                >
                                  <CheckCircle2 size={14} />
                                  {resolvingId === req.id ? "در حال ثبت..." : "انجام شد"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="sup-v2-empty">درخواستی با این فیلتر یافت نشد.</p>
                  )}
                </section>
              </>
            )}

            {activeTab === "access" && (
              <>
                <div className="sup-v2-subtabs">
                  <button
                    type="button"
                    className={`sup-v2-subtab ${accessSubTab === "staff" ? "active" : ""}`}
                    onClick={() => setAccessSubTab("staff")}
                  >
                    مسئولان و دسترسی‌ها
                  </button>
                  <button
                    type="button"
                    className={`sup-v2-subtab ${accessSubTab === "equipment" ? "active" : ""}`}
                    onClick={() => setAccessSubTab("equipment")}
                  >
                    مدیریت تجهیزات و سانس‌ها
                  </button>
                </div>

                {accessSubTab === "staff" && (
                  <div className="sup-v2-two-col">
                    <section className="sup-v2-card">
                      <div className="sup-v2-card-head">
                        <h2>تعیین مسئول جدید</h2>
                      </div>

                      <form className="sup-v2-form" onSubmit={handleCreateAssignment}>
                        <div className="sup-v2-field">
                          <label htmlFor="sup-res-type">نوع خدمت</label>
                          <select
                            id="sup-res-type"
                            className="sup-v2-select"
                            value={selectedResourceType}
                            onChange={(e) => {
                              const nextType = Number(e.target.value) === 2 ? 2 : 1;
                              setSelectedResourceType(nextType);
                              if (nextType === 1) {
                                setUnitNumberInput("");
                                setSelectedDeviceId("");
                              }
                            }}
                          >
                            <option value={1}>ماشین لباس‌شویی (کلی خوابگاه)</option>
                            <option value={2}>جاروبرقی</option>
                          </select>
                        </div>

                        {selectedResourceType === 2 && (
                          <div className="sup-v2-row-2">
                            <div className="sup-v2-field">
                              <label htmlFor="sup-unit-input">{vacuumUnitFieldLabel}</label>
                              <input
                                id="sup-unit-input"
                                type="text"
                                className="sup-v2-input"
                                placeholder={isAminian ? "مثلاً بلوک ۲ یا A" : "مثلاً طبقه ۲"}
                                value={unitNumberInput}
                                onChange={(e) => setUnitNumberInput(e.target.value)}
                              />
                            </div>

                            <div className="sup-v2-field">
                              <label htmlFor="sup-dev-select">دستگاه جاروبرقی (اختیاری)</label>
                              <select
                                id="sup-dev-select"
                                className="sup-v2-select"
                                value={selectedDeviceId}
                                onChange={(e) => setSelectedDeviceId(e.target.value)}
                              >
                                <option value="">همه جاروبرقی‌های محدوده</option>
                                {vacuumDevices.map((d) => (
                                  <option key={d.id} value={String(d.id)}>
                                    {d.name} {d.location ? `(${d.location})` : ""}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        <div className="sup-v2-row-2">
                          <div className="sup-v2-field">
                            <label htmlFor="sup-student-num">شماره دانشجویی</label>
                            <input
                              id="sup-student-num"
                              type="text"
                              className="sup-v2-input"
                              placeholder="مثلاً 401230456"
                              value={studentNumberInput}
                              onChange={(e) => handleStudentNumberChange(e.target.value)}
                            />
                          </div>

                          <div className="sup-v2-field">
                            <label htmlFor="sup-member-pick">انتخاب دانشجو</label>
                            <select
                              id="sup-member-pick"
                              className="sup-v2-select"
                              value={selectedMembershipId}
                              onChange={(e) => handleSelectMemberDropdown(e.target.value)}
                            >
                              <option value="">انتخاب از لیست دانشجویان</option>
                              {studentMembers.map((st) => (
                                <option key={st.id} value={String(st.id)}>
                                  {st.full_name}
                                  {st.student_number ? ` — ${st.student_number}` : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="sup-v2-primary-btn"
                          disabled={savingAssignment}
                        >
                          {savingAssignment ? "در حال ثبت..." : "ثبت مسئول"}
                        </button>
                      </form>
                    </section>

                    <section className="sup-v2-card">
                      <div className="sup-v2-card-head">
                        <h2>مسئولان فعال</h2>
                        <span>{assignments.length} مورد</span>
                      </div>

                      {assignments.length > 0 ? (
                        <div className="sup-v2-list">
                          {assignments.map((a) => (
                            <div key={a.id} className="sup-v2-row">
                              <div className="sup-v2-row-main">
                                <strong>{a.member_name || `عضو #${a.membership}`}</strong>
                                <span>
                                  {a.resource_type === 1
                                    ? "مسئول ماشین لباس‌شویی • کل خوابگاه"
                                    : `مسئول جاروبرقی • ${a.unit_label || a.device_name || ""}`}
                                  {a.student_number ? ` • شماره دانشجویی: ${a.student_number}` : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="sup-v2-cancel-btn"
                                onClick={() => handleDeactivateAssignment(a.id)}
                              >
                                لغو مسئولیت
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="sup-v2-empty">هنوز مسئولی ثبت نشده است.</p>
                      )}
                    </section>
                  </div>
                )}

                {accessSubTab === "equipment" && (
                  <div className="sup-v2-two-col">
                    <section className="sup-v2-card">
                      <div className="sup-v2-card-head">
                        <h2>تجهیزات و سیاست‌های رزرو</h2>
                      </div>

                      {devices.length > 0 ? (
                        <div className="sup-v2-list">
                          {devices.map((dev) => (
                            <div key={dev.id} className="sup-v2-row">
                              <div className="sup-v2-row-main">
                                <strong>{dev.name}</strong>
                                <span>
                                  {dev.resource_type === "Vacuum Cleaner"
                                    ? "جاروبرقی"
                                    : "ماشین لباس‌شویی"}
                                  {dev.location ? ` • ${dev.location}` : ""}
                                </span>
                              </div>
                              <span className={`sup-v2-pill ${dev.is_active ? "done" : "pending"}`}>
                                {dev.is_active ? "فعال" : "غیرفعال"}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="sup-v2-empty">تجهیزی ثبت نشده است.</p>
                      )}

                      {policies.length > 0 && (
                        <div className="sup-v2-policies">
                          {policies.map((p) => (
                            <div key={p.resource_type} className="sup-v2-policy-item">
                              <strong>
                                {p.resource_type === "Vacuum Cleaner"
                                  ? "سیاست جاروبرقی"
                                  : "سیاست لباس‌شویی"}
                              </strong>
                              <span>
                                مدت هر سانس: {p.slot_duration_minutes} دقیقه • حداکثر روزانه:{" "}
                                {p.max_daily_reservations}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="sup-v2-card">
                      <div className="sup-v2-card-head">
                        <h2>مشاهده سانس‌های روزانه</h2>
                      </div>

                      <div className="sup-v2-row-2">
                        <div className="sup-v2-field">
                          <label htmlFor="sup-slot-dev">تجهیز</label>
                          <select
                            id="sup-slot-dev"
                            className="sup-v2-select"
                            value={inspectDeviceId}
                            onChange={(e) => setInspectDeviceId(e.target.value)}
                          >
                            {devices.map((d) => (
                              <option key={d.id} value={String(d.id)}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sup-v2-field">
                          <label htmlFor="sup-slot-date">تاریخ</label>
                          <input
                            id="sup-slot-date"
                            type="date"
                            className="sup-v2-input"
                            value={inspectDate}
                            onChange={(e) => setInspectDate(e.target.value)}
                          />
                        </div>
                      </div>

                      {loadingSlots ? (
                        <p className="sup-v2-empty">در حال دریافت سانس‌ها...</p>
                      ) : deviceSlots.length > 0 ? (
                        <div className="sup-v2-slots-grid">
                          {deviceSlots.map((s) => (
                            <span
                              key={s.id}
                              className={`sup-v2-slot ${s.is_available ? "free" : "booked"}`}
                            >
                              {s.start_datetime.slice(11, 16)} - {s.end_datetime.slice(11, 16)} •{" "}
                              {s.is_available ? "آزاد" : "رزرو شده"}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="sup-v2-empty">سانسی برای این تاریخ ثبت نشده است.</p>
                      )}
                    </section>
                  </div>
                )}
              </>
            )}

            {activeTab === "announcements" && (
              <div className="sup-v2-two-col">
                <section className="sup-v2-card">
                  <div className="sup-v2-card-head">
                    <h2>ایجاد اطلاعیه جدید</h2>
                  </div>

                  <form className="sup-v2-form" onSubmit={handleCreateAnnouncement}>
                    <div className="sup-v2-field">
                      <label htmlFor="sup-ann-title">عنوان اطلاعیه</label>
                      <input
                        id="sup-ann-title"
                        type="text"
                        className="sup-v2-input"
                        placeholder="مثلاً تعمیرات موتورخانه"
                        value={annTitle}
                        onChange={(e) => setAnnTitle(e.target.value)}
                      />
                    </div>

                    <div className="sup-v2-row-2">
                      <div className="sup-v2-field">
                        <label htmlFor="sup-ann-aud">مخاطب اطلاعیه</label>
                        <select
                          id="sup-ann-aud"
                          className="sup-v2-select"
                          value={annAudience}
                          onChange={(e) =>
                            setAnnAudience(e.target.value as "ALL" | "TARGETED")
                          }
                        >
                          <option value="ALL">همه ساکنان خوابگاه</option>
                          <option value="TARGETED">هدفمند (بلوک یا طبقه)</option>
                        </select>
                      </div>

                      {annAudience === "TARGETED" && (
                        <div className="sup-v2-field">
                          <label htmlFor="sup-ann-loc">محدوده هدف</label>
                          <input
                            id="sup-ann-loc"
                            type="text"
                            className="sup-v2-input"
                            placeholder="مثلاً طبقه دوم یا بلوک ۱"
                            value={annLocation}
                            onChange={(e) => setAnnLocation(e.target.value)}
                          />
                        </div>
                      )}
                    </div>

                    <div className="sup-v2-row-2">
                      <div className="sup-v2-field">
                        <label htmlFor="sup-ann-pub">زمان انتشار</label>
                        <input
                          id="sup-ann-pub"
                          type="datetime-local"
                          className="sup-v2-input"
                          value={annPublishAt}
                          onChange={(e) => setAnnPublishAt(e.target.value)}
                        />
                      </div>

                      <div className="sup-v2-field">
                        <label htmlFor="sup-ann-img">تصویر اطلاعیه (اختیاری)</label>
                        <input
                          id="sup-ann-img"
                          type="file"
                          accept="image/*"
                          className="sup-v2-input"
                          onChange={(e) => setAnnImage(e.target.files?.[0] ?? null)}
                        />
                      </div>
                    </div>

                    <div className="sup-v2-field">
                      <label htmlFor="sup-ann-body">متن اطلاعیه</label>
                      <textarea
                        id="sup-ann-body"
                        rows={3}
                        className="sup-v2-textarea"
                        placeholder="شرح اطلاعیه را وارد کنید..."
                        value={annContent}
                        onChange={(e) => setAnnContent(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      className="sup-v2-primary-btn"
                      disabled={creatingAnnouncement}
                    >
                      {creatingAnnouncement ? "در حال انتشار..." : "انتشار اطلاعیه"}
                    </button>
                  </form>
                </section>

                <section className="sup-v2-card">
                  <div className="sup-v2-card-head">
                    <h2>اطلاعیه‌های منتشرشده</h2>
                    <span>{announcements.length} اطلاعیه</span>
                  </div>

                  {announcements.length > 0 ? (
                    <div className="sup-v2-list">
                      {announcements.map((ann) => (
                        <div key={ann.id} className="sup-v2-row">
                          <div className="sup-v2-row-main">
                            <strong>{ann.title}</strong>
                            <span>
                              {ann.audience_type === "ALL"
                                ? "همه ساکنان"
                                : `هدفمند: ${ann.target_location || ""}`}
                              {ann.publish_at
                                ? ` • ${new Date(ann.publish_at).toLocaleDateString("fa-IR")}`
                                : ""}
                            </span>
                            <p className="sup-v2-desc">{ann.content}</p>
                            {ann.image && (
                              <a
                                href={ann.image}
                                target="_blank"
                                rel="noreferrer"
                                className="sup-v2-img-link"
                              >
                                <ImageIcon size={13} />
                                مشاهده تصویر اطلاعیه
                              </a>
                            )}
                          </div>

                          <button
                            type="button"
                            className="sup-v2-cancel-btn"
                            onClick={() => handleDeleteAnnouncement(ann.id)}
                            aria-label={`حذف ${ann.title}`}
                          >
                            <Trash2 size={14} />
                            حذف
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sup-v2-empty">اطلاعیه‌ای ثبت نشده است.</p>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>

      <nav className="sup-v2-bottom-nav" aria-label="ناوبری پایین">
        <button
          type="button"
          className={`sup-v2-nav-item ${activeTab === "home" ? "active" : ""}`}
          onClick={() => setActiveTab("home")}
        >
          <Home size={20} />
          <span>خانه</span>
        </button>

        <button
          type="button"
          className={`sup-v2-nav-item ${activeTab === "requests" ? "active" : ""}`}
          onClick={() => setActiveTab("requests")}
        >
          <Wrench size={20} />
          <span>درخواست‌ها</span>
        </button>

        <button
          type="button"
          className={`sup-v2-nav-item ${activeTab === "access" ? "active" : ""}`}
          onClick={() => setActiveTab("access")}
        >
          <UserCheck size={20} />
          <span>دسترسی‌ها</span>
        </button>

        <button
          type="button"
          className={`sup-v2-nav-item ${activeTab === "announcements" ? "active" : ""}`}
          onClick={() => setActiveTab("announcements")}
        >
          <Megaphone size={20} />
          <span>اطلاعیه‌ها</span>
        </button>
      </nav>
    </div>
  );
}