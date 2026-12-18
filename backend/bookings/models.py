from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone

from organizations.models import Organization, OrganizationMembership



class ResourceType(models.Model):
    """نوع منبع قابل رزرو در خوابگاه؛ مانند لباسشویی یا جاروبرقی."""

    class Code(models.TextChoices):
        WASHING_MACHINE = "washing_machine", "ماشین لباسشویی"
        VACUUM_CLEANER = "vacuum_cleaner", "جاروبرقی"

    code = models.CharField(max_length=30, choices=Code.choices, unique=True)
    title = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return self.title

class BookingPolicy(models.Model):
    """قوانین رزرو هر نوع وسیله در هر خوابگاه."""

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="booking_policies"
    )
    resource_type = models.ForeignKey(
        ResourceType, on_delete=models.PROTECT, related_name="policies"
    )
    slot_minutes = models.PositiveSmallIntegerField(default=45)
    gap_minutes = models.PositiveSmallIntegerField(default=5)
    daily_limit = models.PositiveSmallIntegerField(default=2)
    opening_time = models.TimeField(default="08:00")
    closing_time = models.TimeField(default="22:00")
    booking_days_ahead = models.PositiveSmallIntegerField(default=3)
    booking_open_time = models.TimeField(default="08:00")
    cancel_deadline_hours = models.PositiveSmallIntegerField(default=2)
    no_show_grace_minutes = models.PositiveSmallIntegerField(default=10)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("organization", "resource_type"),
                name="unique_org_resource_booking_policy",
            ),
            models.CheckConstraint(condition=Q(slot_minutes__gt=0), name="booking_slot_minutes_positive"),
            models.CheckConstraint(condition=Q(daily_limit__gt=0), name="booking_daily_limit_positive"),
        ]

    def clean(self):
        if self.opening_time >= self.closing_time:
            raise ValidationError("ساعت شروع فعالیت باید قبل از ساعت پایان باشد.")

    def __str__(self):
        return f"{self.organization} - {self.resource_type}"


class OrganizationDevice(models.Model):
    """یک دستگاه مشخص در یک خوابگاه؛ برای جاروبرقی location محل استقرار است."""

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="booking_devices"
    )
    resource_type = models.ForeignKey(
        ResourceType, on_delete=models.PROTECT, related_name="devices"
    )
    name = models.CharField(max_length=100)
    location = models.CharField(
        max_length=100, blank=True,
        help_text="برای جاروبرقی، شماره طبقه یا بلوک؛ برای لباسشویی خالی بماند.",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("organization_id", "resource_type_id", "name")
        constraints = [
            models.UniqueConstraint(
                fields=("organization", "resource_type", "name"),
                name="unique_named_device_in_org",
            )
        ]

    def clean(self):
        if self.resource_type_id and self.resource_type.code == ResourceType.Code.VACUUM_CLEANER and not self.location.strip():
            raise ValidationError({"location": "محل استقرار جاروبرقی باید مشخص باشد."})

    def __str__(self):
        suffix = f" - {self.location}" if self.location else ""
        return f"{self.organization} - {self.name}{suffix}"


class BookingPeriod(models.Model):
    """بازه‌ای که مدیر خوابگاه می‌تواند برای یک نوع وسیله باز یا بسته کند."""

    class Status(models.TextChoices):
        OPEN = "open", "باز"
        CLOSED = "closed", "بسته"
        CANCELLED = "cancelled", "لغوشده"

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="booking_periods"
    )
    resource_type = models.ForeignKey(
        ResourceType, on_delete=models.PROTECT, related_name="booking_periods"
    )
    start_date = models.DateField()
    end_date = models.DateField()
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.OPEN
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def clean(self):
        super().clean()
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError(
                {"end_date": "تاریخ پایان دوره نمی‌تواند قبل از تاریخ شروع باشد."}
            )

    def __str__(self):
        return f"{self.resource_type.title}: {self.start_date} - {self.end_date}"


class BookingSlot(models.Model):
    """یک بازه زمانی قابل رزرو برای یک دستگاه در یک روز."""

    booking_period = models.ForeignKey(
        BookingPeriod, on_delete=models.CASCADE, related_name="slots"
    )
    device = models.ForeignKey(
        OrganizationDevice, on_delete=models.CASCADE, related_name="slots"
    )
    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("date", "start_time")
        constraints = [
            models.UniqueConstraint(
                fields=("device", "date", "start_time"),
                name="unique_device_slot_start",
            ),
            models.CheckConstraint(
                condition=Q(end_time__gt=models.F("start_time")),
                name="booking_slot_end_after_start",
            ),
        ]
        indexes = [models.Index(fields=("device", "date", "is_active"))]

    def __str__(self):
        return f"{self.device} | {self.date} | {self.start_time}-{self.end_time}"


class Reservation(models.Model):
    """رزرو ثبت‌شده توسط دانشجو برای یک سانس."""

    class Status(models.TextChoices):
        RESERVED = "reserved", "رزروشده"
        CANCELLED = "cancelled", "لغوشده"
        COMPLETED = "completed", "انجام‌شده"
        NO_SHOW = "no_show", "عدم مراجعه"

    slot = models.ForeignKey(
        BookingSlot, on_delete=models.PROTECT, related_name="reservations"
    )
    student = models.ForeignKey(
        OrganizationMembership, on_delete=models.PROTECT, related_name="reservations",
        limit_choices_to={"role": OrganizationMembership.Role.STUDENT},
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.RESERVED)
    created_at = models.DateTimeField(auto_now_add=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name="cancelled_booking_reservations",
    )

    class Meta:
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=("slot",),
                condition=Q(status="reserved"),
                name="one_active_reservation_per_slot",
            )
        ]
        indexes = [models.Index(fields=("status", "created_at"))]

    def clean(self):
        if self.student_id and self.slot_id:
            if self.student.organization_id != self.slot.device.organization_id:
                raise ValidationError("دانشجو و دستگاه باید متعلق به یک خوابگاه باشند.")
            if self.student.role != OrganizationMembership.Role.STUDENT:
                raise ValidationError("فقط دانشجو می‌تواند سانس رزرو کند.")

    def save(self, *args, **kwargs):
        if self.status == self.Status.CANCELLED and self.cancelled_at is None:
            self.cancelled_at = timezone.now()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.student} - {self.slot} ({self.get_status_display()})"


class DeviceStaffAssignment(models.Model):
    """تخصیص مسئول به دستگاه/نوع وسیله و در صورت نیاز یک محل مشخص."""

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="booking_staff_assignments"
    )
    resource_type = models.ForeignKey(
        ResourceType, on_delete=models.PROTECT, related_name="staff_assignments"
    )
    membership = models.ForeignKey(
        OrganizationMembership, on_delete=models.CASCADE, related_name="booking_staff_assignments",
    )
    location = models.CharField(
        max_length=100, blank=True,
        help_text="برای مسئول لباسشویی خالی؛ برای مسئول جاروبرقی طبقه/بلوک مربوطه.",
    )
    is_active = models.BooleanField(default=True)
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("organization", "resource_type", "membership", "location"),
                name="unique_booking_staff_assignment",
            )
        ]

    def clean(self):
        if self.membership_id and self.organization_id:
            if self.membership.organization_id != self.organization_id:
                raise ValidationError({"membership": "مسئول باید عضو همین خوابگاه باشد."})
            if self.membership.role not in (
                OrganizationMembership.Role.STUDENT,
                OrganizationMembership.Role.FACILITIES,
            ):
                raise ValidationError({"membership": "این کاربر نمی‌تواند مسئول رزرو باشد."})
        if self.resource_type_id and self.resource_type.code == ResourceType.Code.VACUUM_CLEANER and not self.location.strip():
            raise ValidationError({"location": "برای مسئول جاروبرقی باید طبقه یا بلوک مشخص شود."})

    def __str__(self):
        return f"{self.organization} - {self.resource_type} - {self.membership}"
