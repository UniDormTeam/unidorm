from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework import serializers

from organizations.models import OrganizationMembership
from .models import (
    BookingPolicy,
    BookingSlot,
    DeviceStaffAssignment,
    OrganizationDevice,
    Reservation,
    ResourceType,
)


class ResourceTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResourceType
        fields = ("id", "code", "title")

# *****************************************

# class OrganizationDeviceSerializer(serializers.ModelSerializer):
#     resource_type = ResourceTypeSerializer(read_only=True)

#     class Meta:
#         model = OrganizationDevice
#         fields = ("id", "name", "location", "resource_type", "is_active")


class OrganizationDeviceSerializer(serializers.ModelSerializer):
    resource_type = serializers.CharField(
        source="resource_type.code",
        read_only=True
    )

    class Meta:
        model = OrganizationDevice
        fields = (
            "id",
            "name",
            "location",
            "resource_type",
            "is_active",
        )

class CreateOrganizationDeviceSerializer(serializers.ModelSerializer):
    resource_type = serializers.CharField(write_only=True)

    location = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True
    )

    class Meta:
        model = OrganizationDevice
        fields = (
            "id",
            "name",
            "location",
            "resource_type",
            "is_active",
        )
        read_only_fields = ("id", "is_active")

    def validate(self, attrs):
        raw_type = attrs.get("resource_type", "").strip().lower()

        type_mapping = {
            "washing machine": ResourceType.Code.WASHING_MACHINE,
            "washing_machine": ResourceType.Code.WASHING_MACHINE,
            "vacuum cleaner": ResourceType.Code.VACUUM_CLEANER,
            "vacuum_cleaner": ResourceType.Code.VACUUM_CLEANER,
        }

        resource_code = type_mapping.get(raw_type)

        if not resource_code:
            raise serializers.ValidationError({
                "resource_type": "نوع دستگاه معتبر نیست."
            })

        resource_type = ResourceType.objects.filter(
            code=resource_code,
            is_active=True
        ).first()

        if not resource_type:
            raise serializers.ValidationError({
                "resource_type": "نوع دستگاه در سیستم تعریف نشده است."
            })

        name = attrs.get("name", "").strip()
        location = (attrs.get("location") or "").strip()

        if not name:
            raise serializers.ValidationError({
                "name": "نام دستگاه الزامی است."
            })

        if (
            resource_type.code == ResourceType.Code.VACUUM_CLEANER
            and not location
        ):
            raise serializers.ValidationError({
                "location": "محل استقرار جاروبرقی باید مشخص شود."
            })

        organization = self.context["organization"]

        if OrganizationDevice.objects.filter(
            organization=organization,
            resource_type=resource_type,
            name=name,
        ).exists():
            raise serializers.ValidationError({
                "name": "دستگاهی با این نام و نوع قبلاً ثبت شده است."
            })

        attrs["resource_type"] = resource_type
        attrs["name"] = name
        attrs["location"] = location

        return attrs

    def create(self, validated_data):
        organization = self.context["organization"]

        device = OrganizationDevice(
            organization=organization,
            **validated_data
        )

        device.full_clean()
        device.save()

        return device


# *****************************************




class BookingSlotSerializer(serializers.ModelSerializer):
    is_reserved = serializers.SerializerMethodField()

    class Meta:
        model = BookingSlot
        fields = ("id", "date", "start_time", "end_time", "is_active", "is_reserved")

    def get_is_reserved(self, obj):
        return obj.reservations.filter(status=Reservation.Status.RESERVED).exists()


class ReservationSerializer(serializers.ModelSerializer):
    student_name = serializers.SerializerMethodField()
    student_number = serializers.SerializerMethodField()
    device_name = serializers.CharField(source="slot.device.name", read_only=True)
    location = serializers.CharField(source="slot.device.location", read_only=True)
    resource_type = serializers.CharField(
        source="slot.device.resource_type.code", read_only=True
    )
    resource_type_title = serializers.CharField(
        source="slot.device.resource_type.title", read_only=True
    )
    date = serializers.DateField(source="slot.date", read_only=True)
    start_time = serializers.TimeField(source="slot.start_time", read_only=True)
    end_time = serializers.TimeField(source="slot.end_time", read_only=True)
    start_datetime = serializers.SerializerMethodField()
    end_datetime = serializers.SerializerMethodField()
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    cancelled_by = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = Reservation
        fields = (
            "id", "status", "status_display", "created_at", "cancelled_at",
            "cancelled_by", "can_cancel",
            "device_name", "location", "resource_type", "resource_type_title",
            "date", "start_time", "end_time", "start_datetime", "end_datetime",
            "student_name", "student_number",
        )

    def get_cancelled_by(self, obj):
        """چه کسی رزرو را لغو کرده است: student / staff / None."""
        if not obj.cancelled_by_id:
            return None
        if obj.student_id and obj.cancelled_by_id == obj.student.user_id:
            return "student"
        return "staff"

    def get_can_cancel(self, obj):
        """لغو توسط مسئول فقط بعد از مهلت عدم مراجعه مجاز است."""
        if obj.status != Reservation.Status.RESERVED:
            return False
        start = self._aware(obj.slot.date, obj.slot.start_time)
        policy = BookingPolicy.objects.filter(
            organization_id=obj.slot.device.organization_id,
            resource_type_id=obj.slot.device.resource_type_id,
            is_active=True,
        ).first()
        grace_minutes = policy.no_show_grace_minutes if policy else 10
        return timezone.now() >= start + timedelta(minutes=grace_minutes)

    def get_student_name(self, obj):
        user = obj.student.user
        return user.get_full_name() or user.username

    def get_student_number(self, obj):
        profile = getattr(obj.student.user, "student_profile", None)
        return profile.student_number if profile else None

    @staticmethod
    def _aware(d, t):
        return timezone.make_aware(datetime.combine(d, t))

    def get_start_datetime(self, obj):
        return self._aware(obj.slot.date, obj.slot.start_time).isoformat()

    def get_end_datetime(self, obj):
        return self._aware(obj.slot.date, obj.slot.end_time).isoformat()


class CreateReservationSerializer(serializers.Serializer):
    slot_id = serializers.IntegerField(min_value=1)


# ---------------------------------------------------------------------------
# مسئولان رزرو (staff-assignments)
# قرارداد فرانت: resource_type عددی ۱ = لباس‌شویی، ۲ = جاروبرقی
# ---------------------------------------------------------------------------
RESOURCE_NUMBER_BY_CODE = {
    ResourceType.Code.WASHING_MACHINE: 1,
    ResourceType.Code.VACUUM_CLEANER: 2,
}
CODE_BY_RESOURCE_NUMBER = {v: k for k, v in RESOURCE_NUMBER_BY_CODE.items()}


def _assignment_device(assignment):
    """دستگاه متناظر تخصیص (برای جاروبرقی از روی محل)."""
    code = assignment.resource_type.code
    if code != ResourceType.Code.VACUUM_CLEANER or not assignment.location:
        return None
    return OrganizationDevice.objects.filter(
        organization=assignment.organization,
        resource_type=assignment.resource_type,
        location=assignment.location,
    ).order_by("-is_active", "id").first()


class StaffAssignmentSerializer(serializers.ModelSerializer):
    membership = serializers.IntegerField(source="membership_id", read_only=True)
    member_name = serializers.SerializerMethodField()
    student_number = serializers.SerializerMethodField()
    resource_type = serializers.SerializerMethodField()
    resource_type_code = serializers.CharField(
        source="resource_type.code", read_only=True
    )
    device = serializers.SerializerMethodField()
    device_name = serializers.SerializerMethodField()
    unit_label = serializers.SerializerMethodField()

    class Meta:
        model = DeviceStaffAssignment
        fields = (
            "id", "membership", "member_name", "student_number",
            "resource_type", "resource_type_code", "device", "device_name",
            "location", "unit_label", "is_active", "assigned_at",
        )
        read_only_fields = fields

    def get_member_name(self, obj):
        user = obj.membership.user
        return user.get_full_name() or user.username

    def get_student_number(self, obj):
        profile = getattr(obj.membership.user, "student_profile", None)
        if profile and profile.student_number:
            return profile.student_number
        return obj.membership.user.username

    def get_resource_type(self, obj):
        return RESOURCE_NUMBER_BY_CODE.get(obj.resource_type.code, 1)

    def get_device(self, obj):
        device = _assignment_device(obj)
        return device.id if device else None

    def get_device_name(self, obj):
        device = _assignment_device(obj)
        return device.name if device else None

    def get_unit_label(self, obj):
        if obj.resource_type.code == ResourceType.Code.VACUUM_CLEANER:
            return obj.location
        return "کل خوابگاه"


class CreateStaffAssignmentSerializer(serializers.Serializer):
    membership = serializers.IntegerField(min_value=1)
    resource_type = serializers.ChoiceField(choices=[1, 2])
    device = serializers.IntegerField(min_value=1, required=False, allow_null=True)

    def validate(self, attrs):
        organization = self.context["organization"]

        membership = OrganizationMembership.objects.select_related("user").filter(
            pk=attrs["membership"],
            organization=organization,
            is_active=True,
        ).first()
        if membership is None:
            raise serializers.ValidationError({
                "membership": "عضو فعالی با این شناسه در این خوابگاه وجود ندارد."
            })
        if membership.role not in (
            OrganizationMembership.Role.STUDENT,
            OrganizationMembership.Role.FACILITIES,
        ):
            raise serializers.ValidationError({
                "membership": "این کاربر نمی‌تواند مسئول رزرو باشد."
            })

        code = CODE_BY_RESOURCE_NUMBER[int(attrs["resource_type"])]
        resource_type = ResourceType.objects.filter(code=code).first()
        if resource_type is None:
            raise serializers.ValidationError({
                "resource_type": "نوع دستگاه در سیستم تعریف نشده است."
            })

        location = ""
        device = None
        if code == ResourceType.Code.VACUUM_CLEANER:
            if not attrs.get("device"):
                raise serializers.ValidationError({
                    "device": "برای مسئول جاروبرقی، دستگاه (طبقه/بلوک) الزامی است."
                })
            device = OrganizationDevice.objects.filter(
                pk=attrs["device"],
                organization=organization,
                resource_type=resource_type,
            ).first()
            if device is None:
                raise serializers.ValidationError({
                    "device": "دستگاه جاروبرقی انتخاب‌شده در این خوابگاه یافت نشد."
                })
            location = (device.location or "").strip()
            if not location:
                raise serializers.ValidationError({
                    "device": "محل استقرار جاروبرقی مشخص نیست."
                })
        elif attrs.get("device"):
            device = OrganizationDevice.objects.filter(
                pk=attrs["device"],
                organization=organization,
                resource_type=resource_type,
            ).first()
            if device is None:
                raise serializers.ValidationError({
                    "device": "دستگاه انتخاب‌شده در این خوابگاه یافت نشد."
                })

        attrs["membership_obj"] = membership
        attrs["resource_type_obj"] = resource_type
        attrs["location"] = location
        attrs["device_obj"] = device
        return attrs

    def create(self, validated_data):
        organization = self.context["organization"]
        membership = validated_data["membership_obj"]
        resource_type = validated_data["resource_type_obj"]
        location = validated_data["location"]

        existing = DeviceStaffAssignment.objects.filter(
            organization=organization,
            resource_type=resource_type,
            membership=membership,
            location=location,
        ).first()

        if existing is not None:
            if existing.is_active:
                raise serializers.ValidationError({
                    "membership": "این کاربر از قبل مسئول این مورد است."
                })
            existing.is_active = True
            existing.save(update_fields=["is_active"])
            return existing

        assignment = DeviceStaffAssignment(
            organization=organization,
            resource_type=resource_type,
            membership=membership,
            location=location,
            is_active=True,
        )
        assignment.full_clean()
        assignment.save()
        return assignment

