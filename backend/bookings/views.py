from datetime import date , datetime
from django.utils import timezone

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from organizations.models import Organization, OrganizationMembership
from .models import (
    BookingPolicy,
    BookingPeriod,
    BookingSlot,
    DeviceStaffAssignment,
    OrganizationDevice,
    Reservation,
    ResourceType,
)
from .serializers import (
    BookingSlotSerializer, CreateReservationSerializer,
    OrganizationDeviceSerializer, ReservationSerializer,
    CreateOrganizationDeviceSerializer,
    CreateStaffAssignmentSerializer, StaffAssignmentSerializer,
)
from .services import cancel_reservation, create_reservation, ensure_slots_for_date, get_student_membership


from organizations.permissions import (
    IsOrgManagerOrAdmin,
    IsOrgMemberOrManager,
)


def api_validation_error(exc):
    if isinstance(exc, DjangoValidationError):
        return ValidationError(exc.messages)
    return ValidationError(str(exc))


# ***********************************************

# class OrganizationResourcesView(APIView):
#     permission_classes = [IsAuthenticated]

#     def get(self, request, organization_id):
#         if not get_student_membership(request.user, organization_id):
#             raise PermissionDenied("عضویت فعال دانشجویی در این خوابگاه ندارید.")
#         devices = OrganizationDevice.objects.filter(
#             organization_id=organization_id, is_active=True,
#             resource_type__is_active=True,
#         ).select_related("resource_type")
#         return Response(OrganizationDeviceSerializer(devices, many=True).data)

class OrganizationResourcesView(APIView):
    permission_classes = [IsAuthenticated]


    def get(self, request, organization_id):
        permission = IsOrgMemberOrManager()

        if not permission.has_permission(request, self):
            raise PermissionDenied(
                "شما اجازه مشاهده منابع این خوابگاه را ندارید."
            )

        devices = OrganizationDevice.objects.filter(
            organization_id=organization_id,
            resource_type__is_active=True,
        ).select_related("resource_type")

        policies = BookingPolicy.objects.filter(
            organization_id=organization_id,
            is_active=True,
        ).select_related("resource_type")

        device_data = OrganizationDeviceSerializer(
            devices,
            many=True
        ).data

        policy_data = [
            {
                "resource_type": policy.resource_type.code,
                "slot_duration_minutes": policy.slot_minutes,
                "gap_minutes": policy.gap_minutes,
                "max_daily_reservations": policy.daily_limit,
                "daily_start_time": policy.opening_time.strftime("%H:%M"),
                "daily_end_time": policy.closing_time.strftime("%H:%M"),
                "cancellation_deadline_hours": policy.cancel_deadline_hours,
                "booking_open_day": policy.booking_days_ahead,
                "booking_open_time": policy.booking_open_time.strftime("%H:%M"),
            }
            for policy in policies
        ]

        return Response({
            "devices": device_data,
            "policies": policy_data,
        })


    def post(self, request, organization_id):
        # ساخت دستگاه فقط برای مدیر همان سازمان یا ادمین کل
        permission = IsOrgManagerOrAdmin()

        if not permission.has_permission(request, self):
            raise PermissionDenied(
                "فقط مدیر این خوابگاه اجازه ثبت دستگاه جدید را دارد."
            )

        organization = get_object_or_404(
            Organization,
            pk=organization_id,
            is_active=True,
        )

        serializer = CreateOrganizationDeviceSerializer(
            data=request.data,
            context={
                "request": request,
                "organization": organization,
            },
        )

        serializer.is_valid(raise_exception=True)
        device = serializer.save()

        return Response(
            OrganizationDeviceSerializer(device).data,
            status=status.HTTP_201_CREATED,
        )

# ***************************************



# class BookingSlotsView(APIView):
#     permission_classes = [IsAuthenticated]

#     def get(self, request, organization_id, resource_type_id):
#         if not get_student_membership(request.user, organization_id):
#             raise PermissionDenied("عضویت فعال دانشجویی در این خوابگاه ندارید.")
#         raw_date = request.query_params.get("date")
#         try:
#             target_date = date.fromisoformat(raw_date)
#         except (TypeError, ValueError):
#             raise ValidationError({"date": "تاریخ را با قالب YYYY-MM-DD ارسال کنید."})
#         policy = get_object_or_404(
#             BookingPolicy, organization_id=organization_id,
#             resource_type_id=resource_type_id, is_active=True,
#         )
#         from .services import validate_booking_window
#         try:
#             validate_booking_window(policy, target_date)
#             ensure_slots_for_date(organization_id, resource_type_id, target_date)
#         except DjangoValidationError as exc:
#             raise api_validation_error(exc)
#         slots = BookingSlot.objects.filter(
#             device__organization_id=organization_id,
#             device__resource_type_id=resource_type_id,
#             device__is_active=True, date=target_date, is_active=True,
#         ).prefetch_related("reservations").order_by("device_id", "start_time")
#         data = []
#         for slot in slots:
#             item = BookingSlotSerializer(slot).data
#             item["device_id"] = slot.device_id
#             item["device_name"] = slot.device.name
#             item["location"] = slot.device.location
#             data.append(item)
#         return Response(data)


class BookingSlotsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id, device_id):

        if not get_student_membership(request.user, organization_id):
            raise PermissionDenied(
                "عضویت فعال دانشجویی در این خوابگاه ندارید."
            )

        raw_date = request.query_params.get("date")

        try:
            target_date = date.fromisoformat(raw_date)
        except (TypeError, ValueError):
            raise ValidationError({
                "date": "تاریخ را با قالب YYYY-MM-DD ارسال کنید."
            })

        device = get_object_or_404(
            OrganizationDevice.objects.select_related(
                "organization", "resource_type"
            ),
            pk=device_id,
            organization_id=organization_id,
            is_active=True,
        )

        policy = get_object_or_404(
            BookingPolicy,
            organization_id=organization_id,
            resource_type=device.resource_type,
            is_active=True,
        )

        from .services import validate_booking_window

        try:
            validate_booking_window(policy, target_date)

            ensure_slots_for_date(
                organization_id,
                device.resource_type_id,
                target_date,
            )

        except DjangoValidationError as exc:
            raise api_validation_error(exc)

        slots = BookingSlot.objects.filter(
            device=device,
            date=target_date,
            is_active=True,
        ).prefetch_related(
            "reservations"
        ).order_by("start_time")

        data = []
        now = timezone.now()

        for slot in slots:
            start = timezone.make_aware(datetime.combine(slot.date, slot.start_time))
            end = timezone.make_aware(datetime.combine(slot.date, slot.end_time))
            reserved = any(
                r.status == Reservation.Status.RESERVED
                for r in slot.reservations.all()
            )

            data.append({
                "id": slot.id,
                "device_id": slot.device_id,
                "device_name": slot.device.name,
                "location": slot.device.location,
                "date": slot.date.isoformat(),
                "start_time": slot.start_time.isoformat(),
                "end_time": slot.end_time.isoformat(),
                "start_datetime": start.isoformat(),
                "end_datetime": end.isoformat(),
                "is_active": slot.is_active,
                "is_reserved": reserved,
                "is_available": bool(slot.is_active and not reserved and start > now),
            })

        return Response({"slots": data})



# ************************************
# class CreateReservationView(APIView):
#     permission_classes = [IsAuthenticated]

#     def post(self, request):
#         serializer = CreateReservationSerializer(data=request.data)
#         serializer.is_valid(raise_exception=True)
#         try:
#             reservation = create_reservation(user=request.user, slot_id=serializer.validated_data["slot_id"])
#         except DjangoValidationError as exc:
#             raise api_validation_error(exc)
#         return Response(ReservationSerializer(reservation).data, status=status.HTTP_201_CREATED)



class CreateReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, slot_id=None):
        data = (
            {"slot_id": slot_id}
            if slot_id is not None
            else request.data
        )

        serializer = CreateReservationSerializer(data=data)
        serializer.is_valid(raise_exception=True)

        try:
            reservation = create_reservation(
                user=request.user,
                slot_id=serializer.validated_data["slot_id"],
            )
        except DjangoValidationError as exc:
            raise api_validation_error(exc)

        result = ReservationSerializer(reservation).data

        return Response(
            {
                **result,
                "reservation_id": reservation.id,
            },
            status=status.HTTP_201_CREATED,
        )

# ************************************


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

        # فیلترهای اختیاری فرانت: دستگاه مشخص و نوع دستگاه (۱ لباس‌شویی، ۲ جاروبرقی)
        raw_device = request.query_params.get("device")
        if raw_device:
            try:
                devices = devices.filter(pk=int(raw_device))
            except (TypeError, ValueError):
                raise ValidationError({"device": "شناسه دستگاه نامعتبر است."})

        raw_resource_type = request.query_params.get("resource_type")
        if raw_resource_type:
            code = {
                "1": ResourceType.Code.WASHING_MACHINE,
                "2": ResourceType.Code.VACUUM_CLEANER,
                "washing_machine": ResourceType.Code.WASHING_MACHINE,
                "vacuum_cleaner": ResourceType.Code.VACUUM_CLEANER,
            }.get(str(raw_resource_type).strip().lower())
            if not code:
                raise ValidationError({"resource_type": "نوع دستگاه نامعتبر است."})
            devices = devices.filter(resource_type__code=code)

        reservations = Reservation.objects.filter(
            slot__device__in=devices, slot__date=target_date,
        ).select_related("student__user", "slot__device__resource_type")
        return Response(ReservationSerializer(reservations, many=True).data)


class StaffCancelReservationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, reservation_id, organization_id=None):
        reservation = get_object_or_404(
            Reservation.objects.select_related(
                "student__user",
                "slot__device__resource_type",
            ),
            pk=reservation_id,
        )
        device = reservation.slot.device
        if organization_id is not None and device.organization_id != int(organization_id):
            raise PermissionDenied("اجازه مدیریت این رزرو را ندارید.")

        # مسئول لباس‌شویی برای کل خوابگاه است و location خالی دارد؛
        # مسئول جاروبرقی فقط برای طبقه/بلوک خودش مجاز است.
        assignment_qs = DeviceStaffAssignment.objects.filter(
            organization=device.organization,
            resource_type=device.resource_type,
            membership__user=request.user,
            membership__is_active=True,
            is_active=True,
        )
        if device.resource_type.code == ResourceType.Code.VACUUM_CLEANER:
            assignment_qs = assignment_qs.filter(location=device.location)
        if not assignment_qs.exists():
            raise PermissionDenied("اجازه مدیریت این رزرو را ندارید.")
        try:
            reservation = cancel_reservation(reservation=reservation, user=request.user, by_staff=True)
        except DjangoValidationError as exc:
            raise api_validation_error(exc)
        return Response(ReservationSerializer(reservation).data)


# ---------------------------------------------------------------------------
# ویرایش و حذف یک دستگاه (قرارداد فرانت: /organizations/{org}/resources/{id}/)
# ---------------------------------------------------------------------------
class OrganizationResourceDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _check_manager(self, request, organization_id):
        permission = IsOrgManagerOrAdmin()
        if not permission.has_permission(request, self):
            raise PermissionDenied(
                "فقط مدیر این خوابگاه اجازه تغییر تجهیزات را دارد."
            )

    def _get_device(self, organization_id, device_id):
        return get_object_or_404(
            OrganizationDevice.objects.select_related("resource_type"),
            pk=device_id,
            organization_id=organization_id,
        )

    def get(self, request, organization_id, device_id):
        self._check_manager(request, organization_id)
        device = self._get_device(organization_id, device_id)
        return Response(OrganizationDeviceSerializer(device).data)

    def patch(self, request, organization_id, device_id):
        self._check_manager(request, organization_id)
        device = self._get_device(organization_id, device_id)

        changed = []
        if "is_active" in request.data:
            raw = request.data.get("is_active")
            if isinstance(raw, str):
                value = raw.strip().lower() in ("1", "true", "yes", "on")
            else:
                value = bool(raw)
            device.is_active = value
            changed.append("is_active")

        if "name" in request.data:
            name = str(request.data.get("name") or "").strip()
            if name:
                device.name = name
                changed.append("name")

        if "location" in request.data:
            device.location = str(request.data.get("location") or "").strip()
            changed.append("location")

        if changed:
            try:
                device.full_clean()
            except DjangoValidationError as exc:
                raise api_validation_error(exc)
            device.save(update_fields=changed)

        return Response(OrganizationDeviceSerializer(device).data)

    def delete(self, request, organization_id, device_id):
        self._check_manager(request, organization_id)
        device = self._get_device(organization_id, device_id)

        # رزرو به سانس PROTECT دارد و سانس به دستگاه CASCADE؛ برای حذف کامل
        # دستگاه، ابتدا رزروها و سانس‌های همین دستگاه پاک می‌شوند.
        with transaction.atomic():
            Reservation.objects.filter(slot__device=device).delete()
            BookingSlot.objects.filter(device=device).delete()
            device.delete()

        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------------------
# مسئولان رزرو (staff-assignments)
# ---------------------------------------------------------------------------
class StaffAssignmentListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id):
        if not IsOrgManagerOrAdmin().has_permission(request, self):
            raise PermissionDenied(
                "فقط مدیر این خوابگاه اجازه مشاهده مسئولان را دارد."
            )
        assignments = DeviceStaffAssignment.objects.filter(
            organization_id=organization_id,
            is_active=True,
        ).select_related(
            "resource_type", "membership__user", "membership__user__student_profile"
        ).order_by("-assigned_at")
        return Response(
            StaffAssignmentSerializer(assignments, many=True).data,
            status=status.HTTP_200_OK,
        )

    def post(self, request, organization_id):
        if not IsOrgManagerOrAdmin().has_permission(request, self):
            raise PermissionDenied(
                "فقط مدیر این خوابگاه اجازه تعیین مسئول را دارد."
            )
        organization = get_object_or_404(
            Organization, pk=organization_id, is_active=True
        )
        serializer = CreateStaffAssignmentSerializer(
            data=request.data,
            context={"organization": organization, "request": request},
        )
        serializer.is_valid(raise_exception=True)
        assignment = serializer.save()
        return Response(
            StaffAssignmentSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class StaffAssignmentDeactivateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, organization_id, assignment_id):
        if not IsOrgManagerOrAdmin().has_permission(request, self):
            raise PermissionDenied(
                "فقط مدیر این خوابگاه اجازه لغو مسئولیت را دارد."
            )
        assignment = get_object_or_404(
            DeviceStaffAssignment,
            pk=assignment_id,
            organization_id=organization_id,
        )
        assignment.is_active = False
        assignment.save(update_fields=["is_active"])
        return Response(
            StaffAssignmentSerializer(assignment).data,
            status=status.HTTP_200_OK,
        )


class MyResponsibilitiesView(APIView):
    """GET /api/organizations/{org}/my-responsibilities/"""

    permission_classes = [IsAuthenticated]

    def get(self, request, organization_id):
        assignments = DeviceStaffAssignment.objects.filter(
            organization_id=organization_id,
            membership__user=request.user,
            membership__is_active=True,
            is_active=True,
        ).select_related(
            "resource_type", "membership__user", "membership__user__student_profile"
        ).order_by("id")
        return Response(
            StaffAssignmentSerializer(assignments, many=True).data,
            status=status.HTTP_200_OK,
        )
