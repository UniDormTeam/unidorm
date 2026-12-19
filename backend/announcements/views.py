from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from organizations.models import Organization, OrganizationMembership

from .models import Announcement
from .serializers import AnnouncementSerializer, is_org_staff

PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _normalize(text):
    return (text or "").translate(PERSIAN_DIGITS).strip().lower()


def _student_location_values(user, organization_id):
    """مقادیر مکانی دانشجو برای تطبیق با target_location."""
    values = []

    membership = (
        OrganizationMembership.objects.filter(
            organization_id=organization_id, user=user, is_active=True
        )
        .values("room_number")
        .first()
    )
    if membership and membership.get("room_number"):
        values.append(membership["room_number"])

    # اگر اپ accounts پروفایل دانشجو با طبقه/بلوک داشته باشد، بدون وابستگی سخت خوانده می‌شود.
    try:
        from accounts.models import StudentProfile

        profile = StudentProfile.objects.filter(user=user).first()
    except Exception:
        profile = None

    if profile is not None:
        for field in ("room_number", "floor", "block", "building"):
            value = getattr(profile, field, None)
            if value:
                values.append(str(value))

    return [_normalize(value) for value in values if _normalize(value)]


def _student_can_see(user, organization_id, announcement):
    if announcement.audience_type == Announcement.AudienceType.ALL:
        return True

    target = _normalize(announcement.target_location)
    if not target:
        return False

    for value in _student_location_values(user, organization_id):
        if value in target or target in value:
            return True

    return False


class AnnouncementListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        organization_id = request.query_params.get("organization")

        if organization_id:
            try:
                organization_id = int(organization_id)
            except (TypeError, ValueError):
                raise ValidationError({"organization": "شناسه خوابگاه نامعتبر است."})

            if is_org_staff(user, organization_id):
                queryset = Announcement.objects.filter(
                    organization_id=organization_id, is_active=True
                ).select_related("author")
            else:
                queryset = Announcement.objects.filter(
                    organization_id=organization_id,
                    is_active=True,
                    publish_at__lte=timezone.now(),
                ).select_related("author")
                queryset = [
                    item
                    for item in queryset
                    if _student_can_see(user, organization_id, item)
                ]
        else:
            # بدون پارامتر خوابگاه: فقط اطلاعیه‌های خوابگاه‌های خود کاربر
            queryset = Announcement.objects.filter(is_active=True).select_related("author")
            org_ids = list(
                OrganizationMembership.objects.filter(
                    user=user, is_active=True
                ).values_list("organization_id", flat=True)
            )
            managed_ids = list(
                Organization.objects.filter(
                    manager_assignments__manager=user,
                    manager_assignments__is_active=True,
                ).values_list("id", flat=True)
            )
            if user.is_superuser:
                pass
            else:
                queryset = queryset.filter(
                    Q(organization_id__in=org_ids) | Q(organization_id__in=managed_ids)
                )
                if not is_org_staff(user, None):
                    now = timezone.now()
                    queryset = [
                        item
                        for item in queryset.exclude(publish_at__gt=now)
                        if is_org_staff(user, item.organization_id)
                        or _student_can_see(user, item.organization_id, item)
                    ]

        serializer = AnnouncementSerializer(
            queryset, many=True, context={"request": request}
        )
        return Response(serializer.data)

    def post(self, request):
        organization_id = request.data.get("organization")
        try:
            organization_id = int(organization_id)
        except (TypeError, ValueError):
            raise ValidationError({"organization": "شناسه خوابگاه نامعتبر است."})

        if not is_org_staff(request.user, organization_id):
            raise PermissionDenied("فقط مدیر یا مسئول این خوابگاه اجازه ثبت اطلاعیه دارد.")

        organization = get_object_or_404(Organization, pk=organization_id)

        serializer = AnnouncementSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        announcement = serializer.save(
            organization=organization,
            author=request.user,
        )

        return Response(
            AnnouncementSerializer(announcement, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class AnnouncementDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get_object(self, pk):
        return get_object_or_404(
            Announcement.objects.select_related("author"), pk=pk
        )

    def get(self, request, pk):
        announcement = self.get_object(pk)
        org_id = announcement.organization_id

        if not is_org_staff(request.user, org_id):
            if (
                not announcement.is_active
                or announcement.publish_at > timezone.now()
                or not _student_can_see(request.user, org_id, announcement)
            ):
                raise PermissionDenied("به این اطلاعیه دسترسی ندارید.")

        return Response(
            AnnouncementSerializer(announcement, context={"request": request}).data
        )

    def patch(self, request, pk):
        announcement = self.get_object(pk)
        if not is_org_staff(request.user, announcement.organization_id):
            raise PermissionDenied("فقط مدیر یا مسئول این خوابگاه اجازه ویرایش اطلاعیه دارد.")

        serializer = AnnouncementSerializer(
            announcement,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def put(self, request, pk):
        return self.patch(request, pk)

    def delete(self, request, pk):
        announcement = self.get_object(pk)
        if not is_org_staff(request.user, announcement.organization_id):
            raise PermissionDenied("فقط مدیر یا مسئول این خوابگاه اجازه حذف اطلاعیه دارد.")

        announcement.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
