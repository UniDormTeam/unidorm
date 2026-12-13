from datetime import date

from django.core.exceptions import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from organizations.models import Organization, OrganizationMembership
from .models import BookingPolicy, BookingSlot, DeviceStaffAssignment, OrganizationDevice, Reservation, ResourceType
from .serializers import (
    BookingSlotSerializer, CreateReservationSerializer,
    OrganizationDeviceSerializer, ReservationSerializer,
)
from .services import cancel_reservation, create_reservation, ensure_slots_for_date, get_student_membership


def api_validation_error(exc):
    if isinstance(exc, DjangoValidationError):
        return ValidationError(exc.messages)
    return ValidationError(str(exc))


class OrganizationResourcesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id):
        if not get_student_membership(request.user, organization_id):
            raise PermissionDenied("عضویت فعال دانشجویی در این خوابگاه ندارید.")
        devices = OrganizationDevice.objects.filter(
            organization_id=organization_id, is_active=True,
            resource_type__is_active=True,
        ).select_related("resource_type")
        return Response(OrganizationDeviceSerializer(devices, many=True).data)


class BookingSlotsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id, resource_type_id):
        if not get_student_membership(request.user, organization_id):
            raise PermissionDenied("عضویت فعال دانشجویی در این خوابگاه ندارید.")
        raw_date = request.query_params.get("date")
        try:
            target_date = date.fromisoformat(raw_date)
        except (TypeError, ValueError):
            raise ValidationError({"date": "تاریخ را با قالب YYYY-MM-DD ارسال کنید."})
        policy = get_object_or_404(
            BookingPolicy, organization_id=organization_id,
            resource_type_id=resource_type_id, is_active=True,
        )
        from .services import validate_booking_window
        try:
            validate_booking_window(policy, target_date)
            ensure_slots_for_date(organization_id, resource_type_id, target_date)
        except DjangoValidationError as exc:
            raise api_validation_error(exc)
        slots = BookingSlot.objects.filter(
            device__organization_id=organization_id,
            device__resource_type_id=resource_type_id,
            device__is_active=True, date=target_date, is_active=True,
        ).prefetch_related("reservations").order_by("device_id", "start_time")
        data = []
        for slot in slots:
            item = BookingSlotSerializer(slot).data
            item["device_id"] = slot.device_id
            item["device_name"] = slot.device.name
            item["location"] = slot.device.location
            data.append(item)
        return Response(data)


class CreateReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CreateReservationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            reservation = create_reservation(user=request.user, slot_id=serializer.validated_data["slot_id"])
        except DjangoValidationError as exc:
            raise api_validation_error(exc)
        return Response(ReservationSerializer(reservation).data, status=status.HTTP_201_CREATED)


class CancelReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, reservation_id):
        reservation = get_object_or_404(Reservation, pk=reservation_id)
        if reservation.student.user_id != request.user.id:
            raise PermissionDenied("اجازه لغو این رزرو را ندارید.")
        try:
            reservation = cancel_reservation(reservation=reservation, user=request.user)
        except DjangoValidationError as exc:
            raise api_validation_error(exc)
        return Response(ReservationSerializer(reservation).data)


class MyReservationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        reservations = Reservation.objects.filter(
            student__user=request.user
        ).select_related("student__user", "slot__device__resource_type")
        return Response(ReservationSerializer(reservations, many=True).data)


class StaffDailyReservationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id):
        raw_date = request.query_params.get("date")
        try:
            target_date = date.fromisoformat(raw_date)
        except (TypeError, ValueError):
            raise ValidationError({"date": "تاریخ را با قالب YYYY-MM-DD ارسال کنید."})
        assignments = DeviceStaffAssignment.objects.filter(
            organization_id=organization_id, membership__user=request.user,
            membership__is_active=True, is_active=True,
        )
        if not assignments.exists():
            raise PermissionDenied("شما مسئول رزرو در این خوابگاه نیستید.")
        device_scope = Q(pk__in=[])
        for assignment in assignments.select_related("resource_type"):
            scope = Q(
                organization_id=organization_id,
                resource_type_id=assignment.resource_type_id,
                is_active=True,
            )
            if assignment.resource_type.code == ResourceType.Code.VACUUM_CLEANER:
                scope &= Q(location=assignment.location)
            device_scope |= scope
        devices = OrganizationDevice.objects.filter(device_scope)
        reservations = Reservation.objects.filter(
            slot__device__in=devices, slot__date=target_date,
        ).select_related("student__user", "slot__device__resource_type")
        return Response(ReservationSerializer(reservations, many=True).data)


class StaffCancelReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, reservation_id):
        reservation = get_object_or_404(Reservation, pk=reservation_id)
        assignment_qs = DeviceStaffAssignment.objects.filter(
            organization=reservation.slot.device.organization,
            resource_type=reservation.slot.device.resource_type,
            membership__user=request.user,
            membership__is_active=True, is_active=True,
        )
        if reservation.slot.device.location:
            assignment_qs = assignment_qs.filter(location=reservation.slot.device.location)
        if not assignment_qs.exists():
            raise PermissionDenied("اجازه مدیریت این رزرو را ندارید.")
        try:
            reservation = cancel_reservation(reservation=reservation, user=request.user, by_staff=True)
        except DjangoValidationError as exc:
            raise api_validation_error(exc)
        return Response(ReservationSerializer(reservation).data)
