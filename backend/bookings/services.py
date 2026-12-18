from datetime import datetime, timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import (
    BookingPolicy,
    BookingPeriod,
    BookingSlot,
    OrganizationDevice,
    OrganizationMembership,
    Reservation,
    ResourceType,
)


def get_student_membership(user, organization_id):
    return OrganizationMembership.objects.filter(
        user=user,
        organization_id=organization_id,
        role=OrganizationMembership.Role.STUDENT,
        is_active=True,
        organization__is_active=True,
    ).first()

# ******************************************
# def generate_slots_for_device(device, target_date):
#     """Create missing daily slots. Existing slots/reservations are preserved."""
#     policy = BookingPolicy.objects.get(
#         organization=device.organization,
#         resource_type=device.resource_type,
#         is_active=True,
#     )
#     cursor = datetime.combine(target_date, policy.opening_time)
#     closing = datetime.combine(target_date, policy.closing_time)
#     step = timedelta(minutes=policy.slot_minutes + policy.gap_minutes)
#     duration = timedelta(minutes=policy.slot_minutes)
#     created = 0

#     while cursor < closing:
#         start = cursor.time()
#         end = (cursor + duration).time()
#         _, was_created = BookingSlot.objects.get_or_create(
#             device=device,
#             date=target_date,
#             start_time=start,
#             defaults={"end_time": end, "is_active": True},
#         )
#         created += int(was_created)
#         cursor += step
#     return created


def generate_slots_for_device(device, target_date):
    """ساخت سانس‌های یک دستگاه در یک تاریخ مشخص."""

    policy = BookingPolicy.objects.filter(
        organization=device.organization,
        resource_type=device.resource_type,
        is_active=True,
    ).first()

    if policy is None:
        raise ValidationError(
            "قوانین رزرو برای این نوع دستگاه تعریف نشده است."
        )

    booking_period = BookingPeriod.objects.filter(
        organization=device.organization,
        resource_type=device.resource_type,
        status=BookingPeriod.Status.OPEN,
        start_date__lte=target_date,
        end_date__gte=target_date,
    ).first()

    if booking_period is None:
        # اگر هیچ دوره‌ای برای این خوابگاه و نوع دستگاه تعریف نشده باشد،
        # یک دوره باز پیش‌فرض می‌سازیم تا رزرو بدون تنظیم دستی کار کند.
        # اگر دوره تعریف شده ولی برای این تاریخ باز نیست، همان خطا برگردانده می‌شود.
        any_period = BookingPeriod.objects.filter(
            organization=device.organization,
            resource_type=device.resource_type,
        ).exists()
        if any_period:
            raise ValidationError(
                "برای این دستگاه در تاریخ انتخاب‌شده دوره رزرو فعالی وجود ندارد."
            )
        today = timezone.localdate()
        booking_period = BookingPeriod.objects.create(
            organization=device.organization,
            resource_type=device.resource_type,
            start_date=today,
            end_date=today + timedelta(days=365),
            status=BookingPeriod.Status.OPEN,
        )

    cursor = datetime.combine(target_date, policy.opening_time)
    closing = datetime.combine(target_date, policy.closing_time)

    step = timedelta(
        minutes=policy.slot_minutes + policy.gap_minutes
    )
    duration = timedelta(minutes=policy.slot_minutes)

    created = 0

    while cursor + duration <= closing:
        start = cursor.time()
        end = (cursor + duration).time()

        _, was_created = BookingSlot.objects.get_or_create(
            device=device,
            date=target_date,
            start_time=start,
            defaults={
                "booking_period": booking_period,
                "end_time": end,
                "is_active": True,
            },
        )

        created += int(was_created)
        cursor += step

    return created


# ******************************************

# def ensure_slots_for_date(organization_id, resource_type_id, target_date):
#     devices = OrganizationDevice.objects.filter(
#         organization_id=organization_id,
#         resource_type_id=resource_type_id,
#         is_active=True,
#     )
#     return sum(generate_slots_for_device(device, target_date) for device in devices)

def ensure_slots_for_date(
    organization_id,
    resource_type_id,
    target_date,
    device_id=None,
):
    devices = OrganizationDevice.objects.filter(
        organization_id=organization_id,
        resource_type_id=resource_type_id,
        is_active=True,
        resource_type__is_active=True,
    )

    if device_id is not None:
        devices = devices.filter(pk=device_id)

    return sum(
        generate_slots_for_device(device, target_date)
        for device in devices
    )



# ******************************************


def validate_booking_window(policy, target_date):
    now = timezone.localtime()
    today = now.date()
    if target_date < today or target_date > today + timedelta(days=policy.booking_days_ahead):
        raise ValidationError("تاریخ انتخاب‌شده خارج از بازه مجاز رزرو است.")
    if target_date == today + timedelta(days=policy.booking_days_ahead) and now.time() < policy.booking_open_time:
        raise ValidationError("رزرو این تاریخ هنوز باز نشده است.")


def create_reservation(*, user, slot_id):
    with transaction.atomic():
        slot = BookingSlot.objects.select_for_update().select_related(
               "booking_period",
                "device__organization",
                "device__resource_type"
        ).get(pk=slot_id)
        policy = BookingPolicy.objects.get(
            organization=slot.device.organization,
            resource_type=slot.device.resource_type,
            is_active=True,
        )
        membership = get_student_membership(user, slot.device.organization_id)
        if membership is None:
            raise ValidationError("شما دانشجوی فعال این خوابگاه نیستید.")
        if not slot.is_active or not slot.device.is_active:
            raise ValidationError("این دستگاه یا سانس در دسترس نیست.")
        if (
        slot.booking_period.status != BookingPeriod.Status.OPEN
        or not (
        slot.booking_period.start_date
        <= slot.date
        <= slot.booking_period.end_date
        )
        ):
            raise ValidationError(
            "دوره رزرو این سانس بسته شده است."
            )
        validate_booking_window(policy, slot.date)

        start_dt = timezone.make_aware(datetime.combine(slot.date, slot.start_time))
        if start_dt <= timezone.now():
            raise ValidationError("زمان شروع این سانس گذشته است.")

        active_count = Reservation.objects.filter(
            student=membership,
            slot__date=slot.date,
            slot__device__resource_type=slot.device.resource_type,
            status=Reservation.Status.RESERVED,
        ).count()
        if active_count >= policy.daily_limit:
            raise ValidationError("تعداد رزروهای مجاز روزانه شما تکمیل شده است.")

        if Reservation.objects.filter(slot=slot, status=Reservation.Status.RESERVED).exists():
            raise ValidationError("این سانس قبلاً رزرو شده است.")
        try:
            return Reservation.objects.create(slot=slot, student=membership)
        except IntegrityError:
            raise ValidationError("این سانس هم‌زمان توسط کاربر دیگری رزرو شد.")


def cancel_reservation(*, reservation, user, by_staff=False):
    with transaction.atomic():
        reservation = Reservation.objects.select_for_update().select_related(
            "slot", "slot__device", "slot__device__resource_type"
        ).get(pk=reservation.pk)
        if reservation.status != Reservation.Status.RESERVED:
            raise ValidationError("این رزرو فعال نیست.")
        now = timezone.now()
        start_dt = timezone.make_aware(datetime.combine(reservation.slot.date, reservation.slot.start_time))
        policy = BookingPolicy.objects.get(
            organization=reservation.slot.device.organization,
            resource_type=reservation.slot.device.resource_type,
        )
        if by_staff:
            allowed_after = start_dt + timedelta(minutes=policy.no_show_grace_minutes)
            if now < allowed_after:
                raise ValidationError("لغو توسط مسئول فقط پس از مهلت عدم مراجعه امکان‌پذیر است.")
            reservation.status = Reservation.Status.CANCELLED
            reservation.cancelled_by = user
            reservation.cancelled_at = now
        else:
            if now >= start_dt - timedelta(hours=policy.cancel_deadline_hours):
                raise ValidationError("مهلت مجاز لغو این رزرو به پایان رسیده است.")
            reservation.status = Reservation.Status.CANCELLED
            reservation.cancelled_by = user
            reservation.cancelled_at = now
        reservation.save(update_fields=["status", "cancelled_by", "cancelled_at"])
        return reservation
