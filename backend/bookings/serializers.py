from rest_framework import serializers

from .models import BookingSlot, OrganizationDevice, Reservation, ResourceType


class ResourceTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ResourceType
        fields = ("id", "code", "title")


class OrganizationDeviceSerializer(serializers.ModelSerializer):
    resource_type = ResourceTypeSerializer(read_only=True)

    class Meta:
        model = OrganizationDevice
        fields = ("id", "name", "location", "resource_type", "is_active")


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
    resource_type = serializers.CharField(source="slot.device.resource_type.title", read_only=True)
    date = serializers.DateField(source="slot.date", read_only=True)
    start_time = serializers.TimeField(source="slot.start_time", read_only=True)
    end_time = serializers.TimeField(source="slot.end_time", read_only=True)

    class Meta:
        model = Reservation
        fields = (
            "id", "status", "created_at", "cancelled_at", "device_name",
            "location", "resource_type", "date", "start_time", "end_time",
            "student_name", "student_number",
        )

    def get_student_name(self, obj):
        user = obj.student.user
        return user.get_full_name() or user.username

    def get_student_number(self, obj):
        profile = getattr(obj.student.user, "student_profile", None)
        return profile.student_number if profile else None


class CreateReservationSerializer(serializers.Serializer):
    slot_id = serializers.IntegerField(min_value=1)
