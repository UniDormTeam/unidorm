import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Home,
  Image as ImageIcon,
  LogOut,
  Megaphone,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserRound,
  Users,
  WashingMachine,
  Wind,
  Wrench,
  X,
} from "lucide-react";

import RawDatePicker, { DateObject } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persian_fa from "react-date-object/locales/persian_fa";

import {
  clearAuthSession,
  getAuthSession,
  getDefaultOrganization,
  getRefreshToken,
} from "../../../services/authSession";
import { logout as logoutRequest } from "../../../services/auth";
import { getErrorMessage } from "../../../services/http";
import {
  createOrganizationAnnouncement,
  createOrganizationResource,
  createStaffAssignment,
  deactivateStaffAssignment,
  deleteOrganizationAnnouncement,
  deleteOrganizationResource,
  fetchOrganizationAnnouncements,
  fetchOrganizationRequests,
  fetchOrganizationResources,
  fetchOrganizationStudentMembers,
  fetchStaffAssignments,
  findVacuumDeviceByLocation,
  isVacuumDevice,
  isWashingDevice,
  setOrganizationResourceActive,
  updateOrganizationRequestStatus,
} from "../../../services/supervisorService";
import type {
  DormAnnouncementItem,
  DormResourceDevice,
  OrganizationMemberOption,
  StaffAssignmentRecord,
  SupervisorActionableStatus,
  SupervisorFaultRequest,
  SupervisorRequestCategory,
  SupervisorRequestStatus,
} from "../../../types/supervisor";
import "./SupervisorDashboard.css";

const DatePicker =
  (RawDatePicker as unknown as { default?: typeof RawDatePicker }).default ??
  RawDatePicker;

type SupervisorTab = "home" | "requests" | "access" | "announcements";
type AccessSubTab = "staff" | "equipment";
type RequestsView = "table" | "floor";

const CATEGORY_LABELS: Record<SupervisorRequestCategory, string> = {
  repairs: "تعمیرات",
  facilities: "تأسیسات",
  internet: "اینترنت",
  other: "سایر",
};

/** برچسب فارسی وضعیت‌ها؛ «بررسی نشده» همان وضعیت پیش‌فرض بک‌اند است. */
const STATUS_LABELS: Record<SupervisorRequestStatus, string> = {
  submitted: "بررسی نشده",
  approved: "تأییدشده",
  in_progress: "در حال بررسی",
  resolved: "انجام‌شده",
  rejected: "ردشده",
  irrelevant: "نامرتبط",
  cancelled: "لغوشده",
};

type StatusFilter = "all" | "open" | "in_progress" | "resolved";

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "همه وضعیت‌ها" },
  { value: "open", label: "بررسی نشده" },
  { value: "in_progress", label: "در حال بررسی" },
  { value: "resolved", label: "انجام‌شده" },
];

const CATEGORY_FILTER_OPTIONS: {
  value: "all" | SupervisorRequestCategory;
  label: string;
}[] = [
  { value: "all", label: "همه دسته‌ها" },
  { value: "repairs", label: "تعمیرات" },
  { value: "facilities", label: "تأسیسات" },
  { value: "internet", label: "اینترنت" },
  { value: "other", label: "سایر" },
];

/** نمایش ارقام لاتین با شکل فارسی در متن‌های رابط کاربری. */
function toFaDigits(value: string): string {
  return value.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

/** تبدیل ارقام فارسی/عربی به لاتین برای مقایسه‌ی شماره دانشجویی. */
function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) =>
      String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))
    )
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .trim();
}

/** تاریخ میلادی ISO را به تاریخ شمسی خوانا تبدیل می‌کند. */
function formatJalaliDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("fa-IR");
}

/** تاریخ شمسی + ساعت انتخابی را به ISO کامل برای فیلد `publish_at` تبدیل می‌کند. */
function buildPublishIso(date: DateObject | null, time: string): string {
  const base = date ? date.toDate() : new Date();
  const [hours, minutes] = time.split(":").map((part) => Number(part));
  base.setHours(
    Number.isFinite(hours) ? hours : 0,
    Number.isFinite(minutes) ? minutes : 0,
    0,
    0
  );
  return base.toISOString();
}

/** حروف اول نام برای دکمه‌ی پروفایل. */
function getUserInitials(fullName?: string): string {
  if (!fullName) return "س";
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join(" ");
}

/**
 * رتبه‌ی عددی طبقه/بلوک برای مرتب‌سازی.
 * ارقام فارسی و برچسب‌هایی مثل «طبقه دوم» هم پشتیبانی می‌شوند.
 */
function floorRank(value?: string): number {
  if (!value) return Number.MAX_SAFE_INTEGER;
  const normalized = normalizeDigits(value);
  const numeric = normalized.match(/\d+/)?.[0];
  if (numeric) return Number(numeric);

  const words: Record<string, number> = {
    اول: 1,
    یکم: 1,
    دوم: 2,
    سوم: 3,
    چهارم: 4,
    پنجم: 5,
    ششم: 6,
    هفتم: 7,
    هشتم: 8,
    نهم: 9,
    دهم: 10,
  };
  for (const [word, rank] of Object.entries(words)) {
    if (value.includes(word)) return rank;
  }
  return Number.MAX_SAFE_INTEGER - 1;
}

/** برچسب وضعیت درخواست؛ اولویت با متن سرور است. */
function requestStatusLabel(request: SupervisorFaultRequest): string {
  return request.status_display?.trim() || STATUS_LABELS[request.status];
}

/** کلاس رنگ برچسب وضعیت. */
function requestStatusClass(status: SupervisorRequestStatus): string {
  if (status === "resolved") return "done";
  if (status === "in_progress") return "progress";
  return "open";
}

/** قلاب تشخیص نمای موبایل برای صفحه‌بندی و مرحله‌بندی فرم‌ها. */
function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 760px)").matches
  );

  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const handleChange = () => setIsMobile(query.matches);
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);

  return isMobile;
}

export default function SupervisorDashboard() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const session = getAuthSession();
  const organization = getDefaultOrganization();
  const organizationId = organization?.organization_id;

  const dormName =
    organization?.organization_name ??
    (session?.user?.profile && "dormitory_name" in session.user.profile
      ? String(session.user.profile.dormitory_name ?? "")
      : "");

  // در امینیان جاروبرقی بر اساس بلوک و در ریحانه بر اساس طبقه تخصیص می‌یابد.
  const isAminian = dormName.includes("امینیان");
  const unitFieldLabel = isAminian ? "بلوک" : "طبقه";

  const [activeTab, setActiveTab] = useState<SupervisorTab>("home");
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // داده‌های اصلی
  const [requests, setRequests] = useState<SupervisorFaultRequest[]>([]);
  const [members, setMembers] = useState<OrganizationMemberOption[]>([]);
  const [devices, setDevices] = useState<DormResourceDevice[]>([]);
  const [assignments, setAssignments] = useState<StaffAssignmentRecord[]>([]);
  const [announcements, setAnnouncements] = useState<DormAnnouncementItem[]>([]);

  // وضعیت بارگذاری و پیام‌ها
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // فیلترها و نمایش درخواست‌ها
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | SupervisorRequestCategory
  >("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [floorFilter, setFloorFilter] = useState("all");
  const [requestsView, setRequestsView] = useState<RequestsView>("table");
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const [openStatusMenuId, setOpenStatusMenuId] = useState<number | null>(null);
  const [updatingRequestId, setUpdatingRequestId] = useState<number | null>(null);
  const [selectedRequest, setSelectedRequest] =
    useState<SupervisorFaultRequest | null>(null);

  // دسترسی‌ها و مسئولان
  const [accessSubTab, setAccessSubTab] = useState<AccessSubTab>("staff");
  const [isAssignmentFormOpen, setIsAssignmentFormOpen] = useState(false);
  const [assignmentStep, setAssignmentStep] = useState<1 | 2>(1);
  const [selectedResourceType, setSelectedResourceType] = useState<1 | 2>(1);
  const [assignmentUnit, setAssignmentUnit] = useState("");
  const [studentNumberInput, setStudentNumberInput] = useState("");
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [replacingAssignment, setReplacingAssignment] =
    useState<StaffAssignmentRecord | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<number | null>(null);

  // تجهیزات
  const [equipmentType, setEquipmentType] = useState<1 | 2>(1);
  const [isDeviceFormOpen, setIsDeviceFormOpen] = useState(false);
  const [deviceNumberInput, setDeviceNumberInput] = useState("");
  const [deviceFloorInput, setDeviceFloorInput] = useState("");
  const [creatingDevice, setCreatingDevice] = useState(false);
  const [pendingDeviceDeleteId, setPendingDeviceDeleteId] = useState<
    number | null
  >(null);
  const [mutatingDeviceId, setMutatingDeviceId] = useState<number | null>(null);

  // اطلاعیه‌ها
  const [isAnnouncementFormOpen, setIsAnnouncementFormOpen] = useState(false);
  const [announcementStep, setAnnouncementStep] = useState<1 | 2>(1);
  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annAudience, setAnnAudience] = useState<"ALL" | "TARGETED">("ALL");
  const [annLocation, setAnnLocation] = useState("");
  const [annPublishDate, setAnnPublishDate] = useState<DateObject | null>(
    () => new DateObject({ calendar: persian, locale: persian_fa })
  );
  const [annPublishTime, setAnnPublishTime] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
  });
  const [annImage, setAnnImage] = useState<File | null>(null);
  const [creatingAnnouncement, setCreatingAnnouncement] = useState(false);
  const [announcementPage, setAnnouncementPage] = useState(1);
  const [pendingAnnDeleteId, setPendingAnnDeleteId] = useState<number | null>(
    null
  );

  /**
   * بارگذاری هم‌زمان همه‌ی داده‌های پنل.
   * هر بخش مستقل است تا خطای یک endpoint مانع نمایش بقیه نشود.
   */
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

    if (results[0].status === "fulfilled") {
      setRequests(results[0].value);
    } else {
      errors.push(getErrorMessage(results[0].reason));
    }

    if (results[1].status === "fulfilled") {
      setMembers(results[1].value);
    } else {
      errors.push(getErrorMessage(results[1].reason));
    }

    if (results[2].status === "fulfilled") {
      setDevices(results[2].value.devices);
    } else {
      errors.push(getErrorMessage(results[2].reason));
    }

    if (results[3].status === "fulfilled") {
      setAssignments(results[3].value);
    } else {
      errors.push(getErrorMessage(results[3].reason));
    }

    if (results[4].status === "fulfilled") {
      setAnnouncements(results[4].value);
    } else {
      errors.push(getErrorMessage(results[4].reason));
    }

    if (errors.length > 0) setErrorMsg(errors[0]);
    setIsLoading(false);
  }, [organizationId]);

  useEffect(() => {
    void loadSupervisorData();
  }, [loadSupervisorData]);

  const washingDevices = useMemo(
    () => devices.filter(isWashingDevice),
    [devices]
  );

  const vacuumDevices = useMemo(() => devices.filter(isVacuumDevice), [devices]);

  /** واحدهای معتبر جاروبرقی (طبقه/بلوک) از محل دستگاه‌های فعال. */
  const vacuumUnits = useMemo(() => {
    const set = new Set<string>();
    vacuumDevices
      .filter((device) => device.is_active)
      .forEach((device) => {
        if (device.location?.trim()) set.add(device.location.trim());
      });
    return Array.from(set).sort((a, b) => floorRank(a) - floorRank(b));
  }, [vacuumDevices]);

  const equipmentDevices = useMemo(
    () => (equipmentType === 1 ? washingDevices : vacuumDevices),
    [equipmentType, washingDevices, vacuumDevices]
  );

  /** شماره دانشجویی واردشده را با اعضای خوابگاه تطبیق می‌دهد. */
  const matchedMember = useMemo(() => {
    const needle = normalizeDigits(studentNumberInput);
    if (!needle) return null;
    return (
      members.find(
        (member) => normalizeDigits(member.student_number ?? "") === needle
      ) ?? null
    );
  }, [members, studentNumberInput]);

  /** فهرست طبقات موجود برای فیلتر درخواست‌ها. */
  const floorOptions = useMemo(() => {
    const set = new Set<string>();
    requests.forEach((request) => {
      const floor = request.floor_or_block?.trim();
      if (floor) set.add(floor);
    });
    return Array.from(set).sort((a, b) => floorRank(a) - floorRank(b));
  }, [requests]);

  /**
   * اعمال فیلترهای جست‌وجو، دسته، وضعیت و طبقه روی درخواست‌ها.
   * هر فیلتر مستقل از کادر جست‌وجو اعمال می‌شود؛ یعنی کلیک روی «طبقه دوم»
   * حتی با کادر جست‌وجوی خالی هم فهرست را فوراً محدود می‌کند.
   */
  const filteredRequests = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return requests.filter((request) => {
      if (categoryFilter !== "all" && request.category !== categoryFilter) {
        return false;
      }

      if (statusFilter === "resolved" && request.status !== "resolved") {
        return false;
      }

      if (statusFilter === "in_progress" && request.status !== "in_progress") {
        return false;
      }

      if (
        statusFilter === "open" &&
        !["submitted", "approved"].includes(request.status)
      ) {
        return false;
      }

      if (
        floorFilter !== "all" &&
        (request.floor_or_block ?? "") !== floorFilter
      ) {
        return false;
      }

      if (!query) return true;

      const haystack = `${request.title} ${request.room_number ?? ""} ${
        request.student_name ?? ""
      } ${request.student_number ?? ""} ${request.floor_or_block ?? ""}`.toLowerCase();

      return haystack.includes(query);
    });
  }, [requests, categoryFilter, statusFilter, floorFilter, searchQuery]);

  /** تعداد فیلترهای فعال؛ برای نشان‌دادن روی دکمه‌ی فیلتر موبایل. */
  const activeFilterCount =
    (categoryFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (floorFilter !== "all" ? 1 : 0);

  /** گروه‌بندی درخواست‌ها بر اساس طبقه/بلوک برای نمای مرتب‌شده. */
  const groupedRequests = useMemo(() => {
    const groups = new Map<string, SupervisorFaultRequest[]>();

    filteredRequests.forEach((request) => {
      const key = request.floor_or_block?.trim() || "نامشخص";
      const bucket = groups.get(key) ?? [];
      bucket.push(request);
      groups.set(key, bucket);
    });

    return Array.from(groups.entries()).sort(
      ([floorA], [floorB]) => floorRank(floorA) - floorRank(floorB)
    );
  }, [filteredRequests]);

  /** درخواست‌های باز برای کارت «نیازمند توجه شما». */
  const pendingRequests = useMemo(
    () =>
      requests.filter(
        (request) =>
          request.status !== "resolved" &&
          request.status !== "cancelled" &&
          request.status !== "irrelevant" &&
          request.status !== "rejected"
      ),
    [requests]
  );

  /** تعداد اطلاعیه در هر صفحه؛ در موبایل کمتر تا صفحه بدون اسکرول جا شود. */
  const announcementsPageSize = isMobile ? 2 : 4;
  const announcementPages = Math.max(
    1,
    Math.ceil(announcements.length / announcementsPageSize)
  );

  // با تغییر تعداد اطلاعیه‌ها شماره صفحه در محدوده‌ی مجاز نگه داشته می‌شود.
  useEffect(() => {
    setAnnouncementPage((page) => Math.min(page, announcementPages));
  }, [announcementPages]);

  // بستن منوی «تغییر وضعیت» با کلیک بیرون از آن.
  useEffect(() => {
    if (openStatusMenuId === null) return;

    const close = () => setOpenStatusMenuId(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [openStatusMenuId]);

  const visibleAnnouncements = announcements.slice(
    (announcementPage - 1) * announcementsPageSize,
    announcementPage * announcementsPageSize
  );

  /** ثبت وضعیت جدید برای درخواست (در حال بررسی / انجام‌شده). */
  async function handleUpdateRequestStatus(
    request: SupervisorFaultRequest,
    status: SupervisorActionableStatus
  ) {
    if (!organizationId || updatingRequestId !== null) return;

    setErrorMsg("");
    setSuccessMsg("");
    setOpenStatusMenuId(null);
    setUpdatingRequestId(request.id);

    try {
      const updated = await updateOrganizationRequestStatus(
        organizationId,
        request.id,
        status
      );

      setRequests((prev) =>
        prev.map((item) =>
          item.id === request.id ? { ...item, ...updated } : item
        )
      );
      setSelectedRequest((current) =>
        current && current.id === request.id
          ? { ...current, ...updated }
          : current
      );
      setSuccessMsg(
        status === "resolved"
          ? "درخواست با وضعیت «انجام‌شده» ثبت شد."
          : "درخواست به وضعیت «در حال بررسی» تغییر کرد."
      );
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setUpdatingRequestId(null);
    }
  }

  /** پاک کردن همه‌ی فیلترهای فهرست درخواست‌ها. */
  function handleClearFilters() {
    setSearchQuery("");
    setCategoryFilter("all");
    setStatusFilter("all");
    setFloorFilter("all");
  }

  /** باز کردن فرم ثبت مسئول؛ در حالت تغییر مسئول، فرم با داده قبلی پر می‌شود. */
  function openAssignmentForm(replace?: StaffAssignmentRecord) {
    setIsAssignmentFormOpen(true);
    setAssignmentStep(1);
    setErrorMsg("");
    setSuccessMsg("");

    if (replace) {
      setReplacingAssignment(replace);
      setSelectedResourceType(replace.resource_type);
      setAssignmentUnit(
        replace.resource_type === 2
          ? replace.unit_label?.replace(/^(طبقه|بلوک)\s*/, "") ?? ""
          : ""
      );
      setStudentNumberInput(replace.student_number ?? "");
    } else {
      setReplacingAssignment(null);
      setSelectedResourceType(1);
      setAssignmentUnit("");
      setStudentNumberInput("");
    }
  }

  /** بستن فرم مسئول و پاک کردن مقادیر. */
  function closeAssignmentForm() {
    setIsAssignmentFormOpen(false);
    setAssignmentStep(1);
    setReplacingAssignment(null);
    setStudentNumberInput("");
    setAssignmentUnit("");
  }

  /**
   * ثبت مسئول جدید.
   * برای جاروبرقی فقط واحد (طبقه/بلوک) از کاربر گرفته می‌شود و شناسه دستگاه
   * متناظر از فهرست تجهیزات استخراج می‌شود؛ ارسال شماره دستگاه لازم نیست.
   */
  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || savingAssignment) return;

    if (!matchedMember) {
      setErrorMsg(
        "دانشجویی با این شماره در خوابگاه ثبت نشده است. شماره دانشجویی را بررسی کنید."
      );
      return;
    }

    if (selectedResourceType === 2 && !assignmentUnit.trim()) {
      setErrorMsg(`انتخاب ${unitFieldLabel} برای مسئول جاروبرقی الزامی است.`);
      return;
    }

    const vacuumDevice =
      selectedResourceType === 2
        ? findVacuumDeviceByLocation(devices, assignmentUnit)
        : null;

    if (selectedResourceType === 2 && !vacuumDevice) {
      setErrorMsg(
        `برای این ${unitFieldLabel} جاروبرقی فعالی ثبت نشده است. ابتدا در بخش تجهیزات دستگاه را تعریف کنید.`
      );
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setSavingAssignment(true);

    try {
      const created = await createStaffAssignment(organizationId, {
        membership: matchedMember.id,
        resource_type: selectedResourceType,
        device: vacuumDevice?.id ?? null,
      });

      const record: StaffAssignmentRecord = {
        ...created,
        member_name: created.member_name || matchedMember.full_name,
        student_number:
          created.student_number ||
          matchedMember.student_number ||
          normalizeDigits(studentNumberInput),
        device_name:
          selectedResourceType === 2
            ? created.device_name || vacuumDevice?.name || null
            : null,
        unit_label:
          selectedResourceType === 2
            ? `${unitFieldLabel} ${assignmentUnit.trim()}`
            : "کل خوابگاه",
      };

      setAssignments((prev) => [record, ...prev]);

      // در حالت تغییر مسئول، رکورد قبلی بعد از ثبت موفق لغو می‌شود.
      let replaceFailed = false;
      if (replacingAssignment) {
        try {
          await deactivateStaffAssignment(
            organizationId,
            replacingAssignment.id
          );
          setAssignments((prev) =>
            prev.filter((item) => item.id !== replacingAssignment.id)
          );
        } catch {
          // مسئول جدید ثبت شده؛ فقط لغو رکورد قبلی ناموفق بوده است.
          replaceFailed = true;
        }
      }

      setSuccessMsg(
        replaceFailed
          ? "مسئول جدید ثبت شد، اما لغو مسئول قبلی ناموفق بود؛ دوباره تلاش کنید."
          : replacingAssignment
            ? "مسئول این مورد با موفقیت تغییر کرد."
            : "مسئول جدید با موفقیت ثبت شد."
      );
      closeAssignmentForm();
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setSavingAssignment(false);
    }
  }

  /** لغو مسئولیت یک رکورد. */
  async function handleDeactivateAssignment(assignment: StaffAssignmentRecord) {
    if (!organizationId || deactivatingId !== null) return;

    setErrorMsg("");
    setSuccessMsg("");
    setDeactivatingId(assignment.id);

    try {
      await deactivateStaffAssignment(organizationId, assignment.id);
      setAssignments((prev) => prev.filter((item) => item.id !== assignment.id));
      setSuccessMsg("مسئولیت لغو شد.");
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setDeactivatingId(null);
    }
  }

  /** فعال/غیرفعال کردن یک دستگاه. */
  async function handleToggleDevice(device: DormResourceDevice) {
    if (!organizationId || mutatingDeviceId !== null) return;

    setErrorMsg("");
    setSuccessMsg("");
    setMutatingDeviceId(device.id);

    try {
      const updated = await setOrganizationResourceActive(
        organizationId,
        device.id,
        !device.is_active
      );

      setDevices((prev) =>
        prev.map((item) =>
          item.id === device.id
            ? { ...item, ...updated, name: item.name || updated.name }
            : item
        )
      );
      setSuccessMsg(
        updated.is_active
          ? "دستگاه فعال شد و دوباره قابل رزرو است."
          : "دستگاه غیرفعال شد؛ رزروهای قبلی حذف نمی‌شوند."
      );
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setMutatingDeviceId(null);
    }
  }

  /** حذف کامل دستگاه با تأیید دوضمنی. */
  async function handleDeleteDevice(device: DormResourceDevice) {
    if (!organizationId || mutatingDeviceId !== null) return;

    if (pendingDeviceDeleteId !== device.id) {
      setPendingDeviceDeleteId(device.id);
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setMutatingDeviceId(device.id);

    try {
      await deleteOrganizationResource(organizationId, device.id);
      setDevices((prev) => prev.filter((item) => item.id !== device.id));
      setSuccessMsg("دستگاه از فهرست تجهیزات حذف شد.");
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setMutatingDeviceId(null);
      setPendingDeviceDeleteId(null);
    }
  }

  /** باز کردن فرم افزودن دستگاه با مقادیر خالی. */
  function openDeviceForm() {
    setDeviceNumberInput("");
    setDeviceFloorInput("");
    setErrorMsg("");
    setSuccessMsg("");
    setIsDeviceFormOpen(true);
  }

  /**
   * افزودن دستگاه جدید.
   * ماشین لباس‌شویی فقط شماره دستگاه می‌خواهد و جاروبرقی فقط طبقه/بلوک.
   */
  async function handleCreateDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || creatingDevice) return;

    const isWashing = equipmentType === 1;
    const input = isWashing ? deviceNumberInput : deviceFloorInput;

    if (!input.trim()) {
      setErrorMsg(
        isWashing
          ? "شماره ماشین لباس‌شویی را وارد کنید."
          : `${unitFieldLabel} جاروبرقی را وارد کنید.`
      );
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    setCreatingDevice(true);

    try {
      const created = await createOrganizationResource(organizationId, {
        name: isWashing
          ? `ماشین لباس‌شویی ${toFaDigits(input.trim())}`
          : `جاروبرقی ${unitFieldLabel} ${toFaDigits(input.trim())}`,
        resource_type: isWashing ? "Washing Machine" : "Vacuum Cleaner",
        location: isWashing ? null : input.trim(),
      });

      setDevices((prev) => [...prev, created]);
      setIsDeviceFormOpen(false);
      setDeviceNumberInput("");
      setDeviceFloorInput("");
      setSuccessMsg("دستگاه جدید اضافه شد.");
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setCreatingDevice(false);
    }
  }

  /** پاک کردن فرم اطلاعیه. */
  function resetAnnouncementForm() {
    setAnnouncementStep(1);
    setAnnTitle("");
    setAnnContent("");
    setAnnAudience("ALL");
    setAnnLocation("");
    setAnnPublishDate(
      new DateObject({ calendar: persian, locale: persian_fa })
    );
    setAnnImage(null);
  }

  /** انتشار اطلاعیه جدید. */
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
        target_location:
          annAudience === "TARGETED" ? annLocation.trim() : null,
        publish_at: buildPublishIso(annPublishDate, annPublishTime),
        image: annImage,
      });

      setAnnouncements((prev) => [created, ...prev]);
      setAnnouncementPage(1);
      setIsAnnouncementFormOpen(false);
      resetAnnouncementForm();
      setSuccessMsg("اطلاعیه منتشر شد.");
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setCreatingAnnouncement(false);
    }
  }

  /** حذف اطلاعیه با تأیید دوضمنی. */
  async function handleDeleteAnnouncement(announcementId: number) {
    if (pendingAnnDeleteId !== announcementId) {
      setPendingAnnDeleteId(announcementId);
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");

    try {
      await deleteOrganizationAnnouncement(announcementId);
      setAnnouncements((prev) =>
        prev.filter((item) => item.id !== announcementId)
      );
      setSuccessMsg("اطلاعیه حذف شد.");
    } catch (error) {
      setErrorMsg(getErrorMessage(error));
    } finally {
      setPendingAnnDeleteId(null);
    }
  }

  /** خروج از حساب: بلک‌لیست refresh token و پاک کردن نشست محلی. */
  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    const refresh = getRefreshToken();
    if (refresh) {
      try {
        await logoutRequest(refresh);
      } catch {
        // خروج محلی حتی با خطای سرور انجام می‌شود تا کاربر قفل نشود.
      }
    }

    clearAuthSession();
    navigate("/login", { replace: true });
  }

  // بدون نشست، پنل قابل استفاده نیست.
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  /**
   * دکمه‌های تغییر وضعیت یک درخواست.
   * در موبایل دو دکمه‌ی واضح و وسط‌چین و در دسکتاپ یک دکمه‌ی «تغییر وضعیت»
   * با منوی بازشو نمایش داده می‌شود تا با برچسب وضعیت اشتباه گرفته نشود.
   */
  function renderRequestActions(
    request: SupervisorFaultRequest,
    variant: "inline" | "stack" = "inline"
  ) {
    const isDone =
      request.status === "resolved" ||
      request.status === "cancelled" ||
      request.status === "irrelevant" ||
      request.status === "rejected";

    if (isDone) {
      return <span className="sup-row-note">بدون اقدام باز</span>;
    }

    const busy = updatingRequestId === request.id;
    const useStack = variant === "stack" || isMobile;

    if (useStack) {
      return (
        <div className="sup-action-stack">
          {request.status !== "in_progress" && (
            <button
              type="button"
              className="sup-action-btn progress"
              disabled={busy}
              onClick={() =>
                void handleUpdateRequestStatus(request, "in_progress")
              }
            >
              <Clock3 size={15} />
              {busy ? "در حال ثبت..." : "در حال بررسی"}
            </button>
          )}

          <button
            type="button"
            className="sup-action-btn done"
            disabled={busy}
            onClick={() => void handleUpdateRequestStatus(request, "resolved")}
          >
            <CheckCircle2 size={15} />
            {busy ? "در حال ثبت..." : "انجام‌شده"}
          </button>
        </div>
      );
    }

    return (
      <div className="sup-status-menu-wrap">
        <button
          type="button"
          className="sup-status-trigger"
          aria-expanded={openStatusMenuId === request.id}
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            setOpenStatusMenuId((current) =>
              current === request.id ? null : request.id
            );
          }}
        >
          {busy ? (
            "در حال ثبت..."
          ) : (
            <>
              تغییر وضعیت
              <ChevronDown size={15} />
            </>
          )}
        </button>

        {openStatusMenuId === request.id && (
          <div
            className="sup-status-menu"
            onClick={(event) => event.stopPropagation()}
          >
            {request.status !== "in_progress" && (
              <button
                type="button"
                className="progress"
                onClick={() =>
                  void handleUpdateRequestStatus(request, "in_progress")
                }
              >
                <Clock3 size={15} />
                در حال بررسی
              </button>
            )}
            <button
              type="button"
              className="done"
              onClick={() => void handleUpdateRequestStatus(request, "resolved")}
            >
              <CheckCircle2 size={15} />
              انجام‌شده
            </button>
          </div>
        )}
      </div>
    );
  }

  /** ردیف‌های جدول درخواست‌ها؛ در موبایل با CSS به کارت تبدیل می‌شود. */
  function renderRequestsTable() {
    return (
      <div className="sup-table-wrap">
        <table className="sup-table">
          <thead>
            <tr>
              <th>عنوان درخواست</th>
              <th>نوع درخواست</th>
              <th>{isAminian ? "بلوک" : "طبقه"}</th>
              <th>اتاق</th>
              <th>تاریخ ثبت</th>
              <th>وضعیت</th>
              <th>جزئیات</th>
              <th>اقدام</th>
            </tr>
          </thead>
          <tbody>
            {filteredRequests.map((request) => (
              <tr key={request.id}>
                <td data-label="عنوان درخواست">
                  <strong>{request.title}</strong>
                  {request.student_name && (
                    <span className="sup-cell-sub">{request.student_name}</span>
                  )}
                </td>
                <td data-label="نوع درخواست">
                  {request.category_display ||
                    CATEGORY_LABELS[request.category]}
                </td>
                <td data-label={isAminian ? "بلوک" : "طبقه"}>
                  {request.floor_or_block
                    ? toFaDigits(request.floor_or_block)
                    : "نامشخص"}
                </td>
                <td data-label="اتاق">{request.room_number || "—"}</td>
                <td data-label="تاریخ ثبت">
                  {formatJalaliDate(request.created_at) || "—"}
                </td>
                <td data-label="وضعیت">
                  <span
                    className={`sup-pill ${requestStatusClass(request.status)}`}
                  >
                    {requestStatusLabel(request)}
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
                  {renderRequestActions(request)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  /** کارت‌های گروه‌بندی‌شده بر اساس طبقه/بلوک. */
  function renderRequestsByFloor() {
    return (
      <div className="sup-floor-groups">
        {groupedRequests.map(([floor, items]) => (
          <section key={floor} className="sup-floor-group">
            <header>
              <strong>
                {isAminian ? "بلوک" : "طبقه"} {toFaDigits(floor)}
              </strong>
              <span>{toFaDigits(String(items.length))} درخواست</span>
            </header>

            <div className="sup-floor-rows">
              {items.map((request) => (
                <div key={request.id} className="sup-floor-row">
                  <div className="sup-row-main">
                    <strong>{request.title}</strong>
                    <span>
                      {request.category_display ||
                        CATEGORY_LABELS[request.category]}
                      {request.room_number
                        ? ` • اتاق ${request.room_number}`
                        : ""}
                      {request.student_name
                        ? ` • ${request.student_name}`
                        : ""}
                      {request.created_at
                        ? ` • ${formatJalaliDate(request.created_at)}`
                        : ""}
                    </span>
                    {request.description && (
                      <p className="sup-row-desc">{request.description}</p>
                    )}
                  </div>

                  <div className="sup-row-side">
                    <span
                      className={`sup-pill ${requestStatusClass(request.status)}`}
                    >
                      {requestStatusLabel(request)}
                    </span>
                    <button
                      type="button"
                      className="sup-link-btn"
                      onClick={() => setSelectedRequest(request)}
                    >
                      مشاهده
                    </button>
                    {renderRequestActions(request, "stack")}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="sup-page" dir="rtl">
      <header className="sup-header">
        <button
          type="button"
          className="sup-avatar-btn"
          aria-label="پروفایل سرپرست"
          onClick={() => setIsProfileOpen((value) => !value)}
        >
          {getUserInitials(session.user.full_name)}
        </button>

        {isProfileOpen && (
          <div className="sup-profile-popover">
            <div className="sup-profile-top">
              <div>
                <strong>{session.user.full_name || "سرپرست خوابگاه"}</strong>
                <span>{session.user.role_display || "سرپرست"}</span>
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
                <span>خوابگاه</span>
                <strong>{dormName || "ثبت نشده"}</strong>
              </div>
              <div>
                <span>شماره تماس</span>
                <strong>{session.user.phone_number || "ثبت نشده"}</strong>
              </div>
            </div>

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

        {isLoading ? (
          <section className="sup-card">
            <p className="sup-empty">در حال بارگذاری اطلاعات...</p>
          </section>
        ) : (
          <>
            {activeTab === "home" && (
              <div className="sup-home">
                <section className="sup-quick-grid">
                  <button
                    type="button"
                    className="sup-quick-card"
                    onClick={() => setActiveTab("requests")}
                  >
                    <span className="sup-quick-icon">
                      <Wrench size={24} />
                    </span>
                    <strong>درخواست‌های خرابی</strong>
                    <span>
                      {pendingRequests.length > 0
                        ? `${toFaDigits(
                            String(pendingRequests.length)
                          )} مورد نیازمند رسیدگی`
                        : "بررسی و ثبت انجام‌شدن"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="sup-quick-card"
                    onClick={() => {
                      setAccessSubTab("staff");
                      setActiveTab("access");
                    }}
                  >
                    <span className="sup-quick-icon">
                      <Users size={24} />
                    </span>
                    <strong>مدیریت دانشجویان مسئول</strong>
                    <span>
                      {toFaDigits(String(assignments.length))} مسئول فعال
                    </span>
                  </button>

                  <button
                    type="button"
                    className="sup-quick-card"
                    onClick={() => {
                      setAccessSubTab("equipment");
                      setActiveTab("access");
                    }}
                  >
                    <span className="sup-quick-icon">
                      <WashingMachine size={24} />
                    </span>
                    <strong>مدیریت تجهیزات</strong>
                    <span>
                      {toFaDigits(
                        String(
                          devices.filter((device) => device.is_active).length
                        )
                      )}{" "}
                      تجهیز فعال
                    </span>
                  </button>

                  <button
                    type="button"
                    className="sup-quick-card"
                    onClick={() => setActiveTab("announcements")}
                  >
                    <span className="sup-quick-icon">
                      <Megaphone size={24} />
                    </span>
                    <strong>اطلاعیه‌ها</strong>
                    <span>
                      {toFaDigits(String(announcements.length))} اطلاعیه
                      منتشرشده
                    </span>
                  </button>
                </section>

                <section className="sup-card sup-pending-card">
                  <div className="sup-card-head">
                    <h2>نیازمند توجه شما</h2>
                    <button
                      type="button"
                      className="sup-link-btn"
                      onClick={() => setActiveTab("requests")}
                    >
                      مشاهده همه
                    </button>
                  </div>

                  {pendingRequests.length > 0 ? (
                    <div className="sup-pending-list">
                      {pendingRequests.slice(0, 4).map((request) => (
                        <div key={request.id} className="sup-pending-row">
                          <div className="sup-row-main">
                            <strong>{request.title}</strong>
                            <span>
                              {request.category_display ||
                                CATEGORY_LABELS[request.category]}
                              {request.floor_or_block
                                ? ` • ${toFaDigits(request.floor_or_block)}`
                                : ""}
                              {request.room_number
                                ? ` • اتاق ${request.room_number}`
                                : ""}
                            </span>
                          </div>

                          <div className="sup-row-actions">
                            <span
                              className={`sup-pill ${requestStatusClass(
                                request.status
                              )}`}
                            >
                              {requestStatusLabel(request)}
                            </span>
                            <button
                              type="button"
                              className="sup-action-btn done"
                              disabled={updatingRequestId === request.id}
                              onClick={() =>
                                void handleUpdateRequestStatus(
                                  request,
                                  "resolved"
                                )
                              }
                            >
                              <CheckCircle2 size={15} />
                              {updatingRequestId === request.id
                                ? "در حال ثبت..."
                                : "انجام‌شده"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sup-empty">درخواست باز جدیدی وجود ندارد.</p>
                  )}
                </section>
              </div>
            )}

            {activeTab === "requests" && (
              <div className="sup-requests">
                <section className="sup-filters-card">
                  <div className="sup-search-row">
                    <div className="sup-search-field">
                      <Search size={16} />
                      <input
                        type="search"
                        placeholder="جست‌وجو در عنوان، اتاق یا دانشجو..."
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

                    <button
                      type="button"
                      className={`sup-filter-toggle ${
                        activeFilterCount > 0 ? "has-filters" : ""
                      }`}
                      onClick={() => setIsFilterSheetOpen(true)}
                    >
                      <SlidersHorizontal size={17} />
                      <span>فیلترها</span>
                      {activeFilterCount > 0 && (
                        <em>{toFaDigits(String(activeFilterCount))}</em>
                      )}
                    </button>
                  </div>

                  {/* چیپ‌های فیلتر: با یک کلیک، نتیجه بدون جست‌وجو هم اعمال می‌شود */}
                  <div className="sup-filter-chips">
                    <div className="sup-chip-group">
                      <span className="sup-chip-label">
                        {isAminian ? "بلوک" : "طبقه"}
                      </span>
                      <button
                        type="button"
                        className={`sup-chip ${
                          floorFilter === "all" ? "active" : ""
                        }`}
                        onClick={() => setFloorFilter("all")}
                      >
                        همه
                      </button>
                      {floorOptions.map((floor) => (
                        <button
                          key={floor}
                          type="button"
                          className={`sup-chip ${
                            floorFilter === floor ? "active" : ""
                          }`}
                          onClick={() => setFloorFilter(floor)}
                        >
                          {toFaDigits(floor)}
                        </button>
                      ))}
                    </div>

                    <div className="sup-chip-group">
                      <span className="sup-chip-label">وضعیت</span>
                      {STATUS_FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={`sup-chip ${
                            statusFilter === option.value ? "active" : ""
                          }`}
                          onClick={() => setStatusFilter(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>

                    <div className="sup-chip-group">
                      <span className="sup-chip-label">دسته</span>
                      {CATEGORY_FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={`sup-chip ${
                            categoryFilter === option.value ? "active" : ""
                          }`}
                          onClick={() => setCategoryFilter(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>

                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        className="sup-chip reset"
                        onClick={handleClearFilters}
                      >
                        پاک کردن فیلترها
                      </button>
                    )}
                  </div>
                </section>

                <section className="sup-card sup-requests-card">
                  <div className="sup-card-head">
                    <h2>
                      درخواست‌های خوابگاه
                      <span className="sup-count-badge">
                        {toFaDigits(String(filteredRequests.length))}
                      </span>
                    </h2>

                    <div className="sup-view-toggle">
                      <button
                        type="button"
                        className={requestsView === "table" ? "active" : ""}
                        onClick={() => setRequestsView("table")}
                      >
                        جدول
                      </button>
                      <button
                        type="button"
                        className={requestsView === "floor" ? "active" : ""}
                        onClick={() => setRequestsView("floor")}
                      >
                        {isAminian ? "بلوک" : "طبقه"}
                      </button>
                    </div>
                  </div>

                  {filteredRequests.length === 0 ? (
                    <p className="sup-empty">درخواستی با این فیلتر یافت نشد.</p>
                  ) : requestsView === "table" ? (
                    renderRequestsTable()
                  ) : (
                    renderRequestsByFloor()
                  )}
                </section>
              </div>
            )}

            {activeTab === "access" && (
              <div className="sup-access">
                <div className="sup-segment-tabs">
                  <button
                    type="button"
                    className={accessSubTab === "staff" ? "active" : ""}
                    onClick={() => setAccessSubTab("staff")}
                  >
                    مسئولان و دسترسی‌ها
                  </button>
                  <button
                    type="button"
                    className={accessSubTab === "equipment" ? "active" : ""}
                    onClick={() => setAccessSubTab("equipment")}
                  >
                    مدیریت تجهیزات
                  </button>
                </div>

                {accessSubTab === "staff" && (
                  <>
                    <div className="sup-toolbar">
                      <button
                        type="button"
                        className="sup-primary-btn"
                        onClick={() => openAssignmentForm()}
                      >
                        <Plus size={16} />
                        افزودن مسئول جدید
                      </button>
                    </div>

                    {assignments.length > 0 ? (
                      <div className="sup-staff-grid">
                        {assignments.map((assignment) => (
                          <article key={assignment.id} className="sup-staff-card">
                            <span
                              className={`sup-pill ${
                                assignment.is_active === false ? "open" : "done"
                              }`}
                            >
                              {assignment.is_active === false
                                ? "غیرفعال"
                                : "فعال"}
                            </span>

                            <h3>{assignment.member_name || "دانشجو"}</h3>
                            <p className="sup-staff-number">
                              شماره دانشجویی:{" "}
                              {assignment.student_number || "ثبت نشده"}
                            </p>

                            <p className="sup-staff-role">
                              {assignment.resource_type === 1
                                ? "مسئول ماشین لباس‌شویی • کل خوابگاه"
                                : `مسئول جاروبرقی • ${toFaDigits(
                                    assignment.unit_label ||
                                      assignment.device_name ||
                                      "بدون محدوده"
                                  )}`}
                            </p>

                            <p className="sup-staff-access">
                              <CheckCircle2 size={14} />
                              دسترسی به پنل همین مسئولیت
                            </p>

                            <div className="sup-staff-actions">
                              <button
                                type="button"
                                className="sup-ghost-btn"
                                onClick={() => openAssignmentForm(assignment)}
                              >
                                تغییر مسئول
                              </button>
                              <button
                                type="button"
                                className="sup-cancel-btn"
                                disabled={deactivatingId === assignment.id}
                                onClick={() =>
                                  void handleDeactivateAssignment(assignment)
                                }
                              >
                                {deactivatingId === assignment.id
                                  ? "در حال لغو..."
                                  : "لغو مسئولیت"}
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <section className="sup-card">
                        <p className="sup-empty">هنوز مسئولی ثبت نشده است.</p>
                      </section>
                    )}
                  </>
                )}

                {accessSubTab === "equipment" && (
                  <>
                    {/* انتخاب نوع تجهیز، دقیقاً با همان طراحی رزرو امکانات دانشجو */}
                    <div className="sup-service-options">
                      <button
                        type="button"
                        className={`sup-service-option ${
                          equipmentType === 1 ? "selected" : ""
                        }`}
                        aria-pressed={equipmentType === 1}
                        onClick={() => setEquipmentType(1)}
                      >
                        <span className="sup-service-icon" aria-hidden="true">
                          <WashingMachine size={22} />
                        </span>
                        <span className="sup-service-text">
                          <strong>ماشین لباس‌شویی</strong>
                          <span>
                            {toFaDigits(String(washingDevices.length))} دستگاه
                          </span>
                        </span>
                        <span className="sup-service-check" aria-hidden="true">
                          {equipmentType === 1 ? "✓" : ""}
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`sup-service-option ${
                          equipmentType === 2 ? "selected" : ""
                        }`}
                        aria-pressed={equipmentType === 2}
                        onClick={() => setEquipmentType(2)}
                      >
                        <span className="sup-service-icon" aria-hidden="true">
                          <Wind size={22} />
                        </span>
                        <span className="sup-service-text">
                          <strong>جاروبرقی</strong>
                          <span>
                            {toFaDigits(String(vacuumDevices.length))} دستگاه
                          </span>
                        </span>
                        <span className="sup-service-check" aria-hidden="true">
                          {equipmentType === 2 ? "✓" : ""}
                        </span>
                      </button>
                    </div>

                    <section className="sup-card sup-equipment-card">
                      <div className="sup-card-head">
                        <h2>
                          {equipmentType === 1
                            ? "ماشین‌های لباس‌شویی"
                            : "جاروبرقی‌ها"}
                          <span className="sup-count-badge">
                            {toFaDigits(String(equipmentDevices.length))}
                          </span>
                        </h2>

                        <button
                          type="button"
                          className="sup-add-btn"
                          onClick={openDeviceForm}
                        >
                          <Plus size={16} />
                          افزودن دستگاه
                        </button>
                      </div>

                      {equipmentDevices.length > 0 ? (
                        <div className="sup-device-list">
                          {equipmentDevices.map((device) => (
                            <div key={device.id} className="sup-device-row">
                              <span className="sup-device-icon">
                                {equipmentType === 1 ? (
                                  <WashingMachine size={20} />
                                ) : (
                                  <Wind size={20} />
                                )}
                              </span>

                              <div className="sup-device-main">
                                <strong>{device.name}</strong>
                                <span>
                                  {device.location
                                    ? `${unitFieldLabel} ${toFaDigits(
                                        device.location
                                      )}`
                                    : "کل خوابگاه"}
                                </span>
                              </div>

                              <span
                                className={`sup-pill ${
                                  device.is_active ? "done" : "open"
                                }`}
                              >
                                {device.is_active ? "فعال" : "غیرفعال"}
                              </span>

                              <div className="sup-device-actions">
                                <button
                                  type="button"
                                  className="sup-ghost-btn"
                                  disabled={mutatingDeviceId === device.id}
                                  onClick={() => void handleToggleDevice(device)}
                                >
                                  {device.is_active
                                    ? "غیرفعال کردن"
                                    : "فعال کردن"}
                                </button>

                                <button
                                  type="button"
                                  className={`sup-cancel-btn ${
                                    pendingDeviceDeleteId === device.id
                                      ? "confirm"
                                      : ""
                                  }`}
                                  disabled={mutatingDeviceId === device.id}
                                  onClick={() => void handleDeleteDevice(device)}
                                >
                                  <Trash2 size={14} />
                                  {pendingDeviceDeleteId === device.id
                                    ? "تأیید حذف"
                                    : "حذف"}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="sup-empty">
                          برای این نوع تجهیز دستگاهی ثبت نشده است.
                        </p>
                      )}
                    </section>
                  </>
                )}
              </div>
            )}

            {activeTab === "announcements" && (
              <div className="sup-ann-page">
                <div className="sup-toolbar">
                  <button
                    type="button"
                    className="sup-primary-btn"
                    onClick={() => {
                      setIsAnnouncementFormOpen(true);
                      setAnnouncementStep(1);
                      setErrorMsg("");
                      setSuccessMsg("");
                    }}
                  >
                    <Plus size={16} />
                    ایجاد اطلاعیه جدید
                  </button>
                </div>

                <section className="sup-card sup-ann-card">
                  <div className="sup-card-head">
                    <h2>
                      اطلاعیه‌های خوابگاه
                      <span className="sup-count-badge">
                        {toFaDigits(String(announcements.length))}
                      </span>
                    </h2>
                  </div>

                  {visibleAnnouncements.length > 0 ? (
                    <div className="sup-ann-list">
                      {visibleAnnouncements.map((announcement) => (
                        <article key={announcement.id} className="sup-ann-item">
                          <div className="sup-ann-top">
                            <h3>{announcement.title}</h3>
                            <span className="sup-pill done">
                              {announcement.publish_at &&
                              new Date(announcement.publish_at) > new Date()
                                ? "زمان‌بندی‌شده"
                                : "منتشرشده"}
                            </span>
                          </div>

                          <p className="sup-ann-meta">
                            {announcement.audience_type === "ALL"
                              ? "همه ساکنان"
                              : `هدفمند: ${announcement.target_location || "—"}`}
                            {announcement.publish_at
                              ? ` • ${formatJalaliDate(
                                  announcement.publish_at
                                )}`
                              : ""}
                          </p>

                          <p className="sup-ann-desc">{announcement.content}</p>

                          <div className="sup-ann-actions">
                            {announcement.image && (
                              <a
                                href={announcement.image}
                                target="_blank"
                                rel="noreferrer"
                                className="sup-img-link"
                              >
                                <ImageIcon size={13} />
                                تصویر اطلاعیه
                              </a>
                            )}

                            <button
                              type="button"
                              className={`sup-cancel-btn ${
                                pendingAnnDeleteId === announcement.id
                                  ? "confirm"
                                  : ""
                              }`}
                              onClick={() =>
                                void handleDeleteAnnouncement(announcement.id)
                              }
                            >
                              <Trash2 size={14} />
                              {pendingAnnDeleteId === announcement.id
                                ? "تأیید حذف"
                                : "حذف"}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="sup-empty">اطلاعیه‌ای ثبت نشده است.</p>
                  )}

                  {announcementPages > 1 && (
                    <div className="sup-pagination">
                      <button
                        type="button"
                        onClick={() =>
                          setAnnouncementPage((page) => Math.max(1, page - 1))
                        }
                        disabled={announcementPage === 1}
                        aria-label="صفحه قبلی"
                      >
                        <ChevronRight size={18} />
                      </button>

                      {Array.from(
                        { length: announcementPages },
                        (_, index) => index + 1
                      ).map((page) => (
                        <button
                          type="button"
                          key={page}
                          className={announcementPage === page ? "active" : ""}
                          onClick={() => setAnnouncementPage(page)}
                          aria-current={
                            announcementPage === page ? "page" : undefined
                          }
                        >
                          {toFaDigits(String(page))}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          setAnnouncementPage((page) =>
                            Math.min(announcementPages, page + 1)
                          )
                        }
                        disabled={announcementPage === announcementPages}
                        aria-label="صفحه بعدی"
                      >
                        <ChevronLeft size={18} />
                      </button>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>

      <nav className="sup-bottom-nav" aria-label="ناوبری پایین">
        <button
          type="button"
          className={`sup-nav-item ${activeTab === "home" ? "active" : ""}`}
          onClick={() => setActiveTab("home")}
        >
          <Home size={20} />
          <span>خانه</span>
        </button>

        <button
          type="button"
          className={`sup-nav-item ${activeTab === "requests" ? "active" : ""}`}
          onClick={() => setActiveTab("requests")}
        >
          <Wrench size={20} />
          <span>درخواست‌ها</span>
        </button>

        <button
          type="button"
          className={`sup-nav-item ${activeTab === "access" ? "active" : ""}`}
          onClick={() => setActiveTab("access")}
        >
          <UserCheck size={20} />
          <span>دسترسی‌ها</span>
        </button>

        <button
          type="button"
          className={`sup-nav-item ${
            activeTab === "announcements" ? "active" : ""
          }`}
          onClick={() => setActiveTab("announcements")}
        >
          <Megaphone size={20} />
          <span>اطلاعیه‌ها</span>
        </button>
      </nav>

      {/* پنل فیلتر موبایل؛ در دسکتاپ به شکل کارت وسط صفحه نمایش داده نمی‌شود */}
      {isFilterSheetOpen && (
        <div
          className="sup-sheet-backdrop"
          role="presentation"
          onClick={() => setIsFilterSheetOpen(false)}
        >
          <div
            className="sup-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="فیلتر درخواست‌ها"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sup-sheet-head">
              <h2>فیلترها</h2>
              <button
                type="button"
                className="sup-close-btn"
                onClick={() => setIsFilterSheetOpen(false)}
                aria-label="بستن فیلترها"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sup-sheet-body">
              <div className="sup-sheet-group">
                <span className="sup-chip-label">
                  {isAminian ? "بلوک" : "طبقه"}
                </span>
                <div className="sup-chip-wrap">
                  <button
                    type="button"
                    className={`sup-chip ${
                      floorFilter === "all" ? "active" : ""
                    }`}
                    onClick={() => setFloorFilter("all")}
                  >
                    همه
                  </button>
                  {floorOptions.map((floor) => (
                    <button
                      key={floor}
                      type="button"
                      className={`sup-chip ${
                        floorFilter === floor ? "active" : ""
                      }`}
                      onClick={() => setFloorFilter(floor)}
                    >
                      {toFaDigits(floor)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sup-sheet-group">
                <span className="sup-chip-label">وضعیت</span>
                <div className="sup-chip-wrap">
                  {STATUS_FILTER_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`sup-chip ${
                        statusFilter === option.value ? "active" : ""
                      }`}
                      onClick={() => setStatusFilter(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sup-sheet-group">
                <span className="sup-chip-label">دسته</span>
                <div className="sup-chip-wrap">
                  {CATEGORY_FILTER_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`sup-chip ${
                        categoryFilter === option.value ? "active" : ""
                      }`}
                      onClick={() => setCategoryFilter(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="sup-sheet-actions">
              <button
                type="button"
                className="sup-primary-btn"
                onClick={() => setIsFilterSheetOpen(false)}
              >
                نمایش {toFaDigits(String(filteredRequests.length))} درخواست
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="sup-ghost-btn"
                  onClick={handleClearFilters}
                >
                  پاک کردن فیلترها
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* فرم تعیین مسئول: دسکتاپ حباب وسط صفحه، موبایل پنل پایین‌کشویی */}
      {isAssignmentFormOpen && (
        <div
          className="sup-sheet-backdrop"
          role="presentation"
          onClick={closeAssignmentForm}
        >
          <div
            className="sup-sheet sup-assignment-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="تعیین مسئول"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sup-sheet-head">
              <h2>
                {replacingAssignment ? "تغییر مسئول" : "تعیین مسئول جدید"}
              </h2>
              <button
                type="button"
                className="sup-close-btn"
                onClick={closeAssignmentForm}
                aria-label="بستن فرم مسئول"
              >
                <X size={16} />
              </button>
            </div>

            {replacingAssignment && (
              <p className="sup-sheet-note">
                مسئول فعلی: {replacingAssignment.member_name} • پس از ثبت،
                مسئولیت قبلی لغو می‌شود.
              </p>
            )}

            {isMobile && (
              <div className="sup-progress" aria-label={`مرحله ${assignmentStep} از ۲`}>
                <div className="sup-progress-label">
                  <span>مرحله {toFaDigits(String(assignmentStep))} از ۲</span>
                  <span>
                    {assignmentStep === 1
                      ? "نوع خدمت و محدوده"
                      : "شماره دانشجویی و تأیید"}
                  </span>
                </div>
                <div className="sup-progress-track">
                  <span className={assignmentStep === 2 ? "completed" : ""} />
                </div>
              </div>
            )}

            <form className="sup-form" onSubmit={handleCreateAssignment}>
              {(!isMobile || assignmentStep === 1) && (
                <div className="sup-form-step">
                  <div className="sup-service-options compact">
                    <button
                      type="button"
                      className={`sup-service-option ${
                        selectedResourceType === 1 ? "selected" : ""
                      }`}
                      onClick={() => {
                        setSelectedResourceType(1);
                        setAssignmentUnit("");
                      }}
                    >
                      <span className="sup-service-icon" aria-hidden="true">
                        <WashingMachine size={20} />
                      </span>
                      <span className="sup-service-text">
                        <strong>مسئول ماشین لباس‌شویی</strong>
                        <span>کل خوابگاه</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`sup-service-option ${
                        selectedResourceType === 2 ? "selected" : ""
                      }`}
                      onClick={() => setSelectedResourceType(2)}
                    >
                      <span className="sup-service-icon" aria-hidden="true">
                        <Wind size={20} />
                      </span>
                      <span className="sup-service-text">
                        <strong>مسئول جاروبرقی</strong>
                        <span>بر اساس {unitFieldLabel}</span>
                      </span>
                    </button>
                  </div>

                  {selectedResourceType === 2 && (
                    <div className="sup-field">
                      <label htmlFor="sup-unit">{unitFieldLabel}</label>
                      <select
                        id="sup-unit"
                        className="sup-select"
                        value={assignmentUnit}
                        onChange={(event) =>
                          setAssignmentUnit(event.target.value)
                        }
                      >
                        <option value="">انتخاب {unitFieldLabel}</option>
                        {vacuumUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                      {vacuumUnits.length === 0 && (
                        <p className="sup-field-hint">
                          جاروبرقی فعالی ثبت نشده است؛ ابتدا از بخش تجهیزات
                          دستگاه را تعریف کنید.
                        </p>
                      )}
                    </div>
                  )}

                  {isMobile && (
                    <button
                      type="button"
                      className="sup-primary-btn"
                      disabled={selectedResourceType === 2 && !assignmentUnit}
                      onClick={() => setAssignmentStep(2)}
                    >
                      مرحله بعد
                    </button>
                  )}
                </div>
              )}

              {(!isMobile || assignmentStep === 2) && (
                <div className="sup-form-step">
                  <div className="sup-field">
                    <label htmlFor="sup-student-num">شماره دانشجویی مسئول</label>
                    <input
                      id="sup-student-num"
                      type="text"
                      inputMode="numeric"
                      className="sup-input"
                      placeholder="مثلاً 401230456"
                      value={studentNumberInput}
                      onChange={(event) =>
                        setStudentNumberInput(event.target.value)
                      }
                    />
                  </div>

                  {studentNumberInput.trim() && (
                    <div
                      className={`sup-student-check ${
                        matchedMember ? "ok" : "missing"
                      }`}
                    >
                      {matchedMember ? (
                        <>
                          <UserRound size={18} />
                          <div>
                            <strong>{matchedMember.full_name}</strong>
                            <span>
                              شماره دانشجویی:{" "}
                              {matchedMember.student_number ||
                                normalizeDigits(studentNumberInput)}
                              {matchedMember.room_number
                                ? ` • اتاق ${matchedMember.room_number}`
                                : ""}
                            </span>
                          </div>
                        </>
                      ) : (
                        <span>
                          دانشجویی با این شماره در این خوابگاه پیدا نشد.
                        </span>
                      )}
                    </div>
                  )}

                  <div className="sup-form-actions">
                    {isMobile && (
                      <button
                        type="button"
                        className="sup-ghost-btn"
                        onClick={() => setAssignmentStep(1)}
                      >
                        مرحله قبل
                      </button>
                    )}
                    <button
                      type="submit"
                      className="sup-primary-btn"
                      disabled={savingAssignment || !matchedMember}
                    >
                      {savingAssignment
                        ? "در حال ثبت..."
                        : replacingAssignment
                          ? "ثبت تغییر مسئول"
                          : "ثبت مسئول"}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* فرم افزودن دستگاه */}
      {isDeviceFormOpen && (
        <div
          className="sup-sheet-backdrop"
          role="presentation"
          onClick={() => setIsDeviceFormOpen(false)}
        >
          <div
            className="sup-sheet sup-device-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="افزودن دستگاه"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sup-sheet-head">
              <h2>
                افزودن{" "}
                {equipmentType === 1 ? "ماشین لباس‌شویی" : "جاروبرقی"}
              </h2>
              <button
                type="button"
                className="sup-close-btn"
                onClick={() => setIsDeviceFormOpen(false)}
                aria-label="بستن فرم دستگاه"
              >
                <X size={16} />
              </button>
            </div>

            <form className="sup-form" onSubmit={handleCreateDevice}>
              {equipmentType === 1 ? (
                <div className="sup-field">
                  <label htmlFor="sup-device-number">
                    شماره ماشین لباس‌شویی
                  </label>
                  <input
                    id="sup-device-number"
                    type="text"
                    inputMode="numeric"
                    className="sup-input"
                    placeholder="مثلاً ۳"
                    value={deviceNumberInput}
                    onChange={(event) =>
                      setDeviceNumberInput(event.target.value)
                    }
                  />
                </div>
              ) : (
                <div className="sup-field">
                  <label htmlFor="sup-device-floor">{unitFieldLabel}</label>
                  <input
                    id="sup-device-floor"
                    type="text"
                    className="sup-input"
                    placeholder={
                      isAminian ? "مثلاً بلوک ۱" : "مثلاً طبقه دوم یا ۲"
                    }
                    value={deviceFloorInput}
                    onChange={(event) =>
                      setDeviceFloorInput(event.target.value)
                    }
                  />
                </div>
              )}

              <div className="sup-form-actions">
                <button
                  type="submit"
                  className="sup-primary-btn"
                  disabled={creatingDevice}
                >
                  {creatingDevice ? "در حال ثبت..." : "افزودن دستگاه"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                {selectedRequest.category_display ||
                  CATEGORY_LABELS[selectedRequest.category]}
              </span>
              <span
                className={`sup-pill ${requestStatusClass(selectedRequest.status)}`}
              >
                {requestStatusLabel(selectedRequest)}
              </span>
              {selectedRequest.floor_or_block && (
                <span className="sup-pill">
                  <Building2 size={12} />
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
              {renderRequestActions(selectedRequest, "stack")}
            </div>
          </div>
        </div>
      )}

      {isAnnouncementFormOpen && (
        <div
          className="sup-modal-backdrop"
          role="presentation"
          onClick={() => setIsAnnouncementFormOpen(false)}
        >
          <div
            className="sup-modal sup-ann-modal"
            role="dialog"
            aria-modal="true"
            aria-label="ایجاد اطلاعیه جدید"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sup-modal-head">
              <h2>ایجاد اطلاعیه جدید</h2>
              <button
                type="button"
                className="sup-close-btn"
                onClick={() => setIsAnnouncementFormOpen(false)}
                aria-label="بستن"
              >
                <X size={16} />
              </button>
            </div>

            {isMobile && (
              <div
                className="sup-progress"
                aria-label={`مرحله ${announcementStep} از ۲`}
              >
                <div className="sup-progress-label">
                  <span>مرحله {toFaDigits(String(announcementStep))} از ۲</span>
                  <span>
                    {announcementStep === 1
                      ? "عنوان و مخاطب"
                      : "متن و انتشار"}
                  </span>
                </div>
                <div className="sup-progress-track">
                  <span className={announcementStep === 2 ? "completed" : ""} />
                </div>
              </div>
            )}

            <form className="sup-form" onSubmit={handleCreateAnnouncement}>
              {(!isMobile || announcementStep === 1) && (
                <div className="sup-form-step">
                  <div className="sup-field">
                    <label htmlFor="sup-ann-title">عنوان اطلاعیه</label>
                    <input
                      id="sup-ann-title"
                      type="text"
                      className="sup-input"
                      placeholder="مثلاً تعمیرات موتورخانه"
                      value={annTitle}
                      onChange={(event) => setAnnTitle(event.target.value)}
                    />
                  </div>

                  <div className="sup-row-2">
                    <div className="sup-field">
                      <label htmlFor="sup-ann-audience">مخاطب اطلاعیه</label>
                      <select
                        id="sup-ann-audience"
                        className="sup-select"
                        value={annAudience}
                        onChange={(event) =>
                          setAnnAudience(
                            event.target.value as "ALL" | "TARGETED"
                          )
                        }
                      >
                        <option value="ALL">همه ساکنان خوابگاه</option>
                        <option value="TARGETED">
                          هدفمند (بلوک یا طبقه)
                        </option>
                      </select>
                    </div>

                    {annAudience === "TARGETED" && (
                      <div className="sup-field">
                        <label htmlFor="sup-ann-location">محدوده هدف</label>
                        <input
                          id="sup-ann-location"
                          type="text"
                          className="sup-input"
                          placeholder="مثلاً طبقه دوم یا بلوک ۱"
                          value={annLocation}
                          onChange={(event) =>
                            setAnnLocation(event.target.value)
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div className="sup-row-2">
                    <div className="sup-field">
                      <label htmlFor="sup-ann-date">تاریخ انتشار</label>
                      <DatePicker
                        id="sup-ann-date"
                        value={annPublishDate}
                        onChange={(value) => {
                          if (value instanceof DateObject) {
                            setAnnPublishDate(value);
                          }
                        }}
                        calendar={persian}
                        locale={persian_fa}
                        format="YYYY/MM/DD"
                        calendarPosition="bottom-right"
                        placeholder="انتخاب روز"
                        editable={false}
                        inputClass="sup-date-input"
                      />
                    </div>

                    <div className="sup-field">
                      <label htmlFor="sup-ann-time">ساعت انتشار</label>
                      <input
                        id="sup-ann-time"
                        type="time"
                        className="sup-input"
                        value={annPublishTime}
                        onChange={(event) =>
                          setAnnPublishTime(event.target.value)
                        }
                      />
                    </div>
                  </div>

                  {isMobile && (
                    <button
                      type="button"
                      className="sup-primary-btn"
                      disabled={!annTitle.trim()}
                      onClick={() => setAnnouncementStep(2)}
                    >
                      مرحله بعد
                    </button>
                  )}
                </div>
              )}

              {(!isMobile || announcementStep === 2) && (
                <div className="sup-form-step">
                  <div className="sup-field">
                    <label htmlFor="sup-ann-content">متن اطلاعیه</label>
                    <textarea
                      id="sup-ann-content"
                      rows={4}
                      className="sup-textarea"
                      placeholder="شرح اطلاعیه را وارد کنید..."
                      value={annContent}
                      onChange={(event) => setAnnContent(event.target.value)}
                    />
                  </div>

                  <div className="sup-field">
                    <label htmlFor="sup-ann-image">
                      تصویر اطلاعیه (اختیاری)
                    </label>
                    <input
                      id="sup-ann-image"
                      type="file"
                      accept="image/*"
                      className="sup-input"
                      onChange={(event) =>
                        setAnnImage(event.target.files?.[0] ?? null)
                      }
                    />
                  </div>

                  <div className="sup-form-actions">
                    {isMobile && (
                      <button
                        type="button"
                        className="sup-ghost-btn"
                        onClick={() => setAnnouncementStep(1)}
                      >
                        مرحله قبل
                      </button>
                    )}
                    <button
                      type="submit"
                      className="sup-primary-btn"
                      disabled={creatingAnnouncement}
                    >
                      {creatingAnnouncement
                        ? "در حال انتشار..."
                        : "انتشار اطلاعیه"}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
