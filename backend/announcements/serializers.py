from rest_framework import serializers

from organizations.models import Organization, OrganizationMembership

from .models import Announcement


def is_org_staff(user, organization_id):
    """مدیر کل، مدیر خوابگاه یا مسئول خوابگاه (تأسیسات/اینترنت)."""
    if not (user and user.is_authenticated):
        return False
    if user.is_superuser:
        return True
    if not organization_id:
        return False
    if Organization.objects.filter(
        pk=organization_id,
        manager_assignments__manager=user,
        manager_assignments__is_active=True,
    ).exists():
        return True
    return OrganizationMembership.objects.filter(
        organization_id=organization_id,
        user=user,
        is_active=True,
        role__in=[
            OrganizationMembership.Role.FACILITIES,
            OrganizationMembership.Role.INTERNET,
        ],
    ).exists()


class AnnouncementSerializer(serializers.ModelSerializer):
    author = serializers.SerializerMethodField()
    # ورودی: فایل عکس در multipart قابل ذخیره است؛ خروجی در to_representation
    # به آدرس کامل تبدیل می‌شود.
    image = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Announcement
        fields = (
            "id",
            "title",
            "content",
            "image",
            "organization",
            "author",
            "audience_type",
            "target_location",
            "publish_at",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "author", "created_at", "updated_at")
        extra_kwargs = {
            "organization": {"required": True},
            # در درخواست multipart، DRF فیلد غایب را False می‌گیرد؛
            # پس مقدار پیش‌فرض True صریحاً گذاشته می‌شود.
            "is_active": {"required": False, "default": True},
        }

    def get_author(self, obj):
        return {
            "id": obj.author_id,
            "display_name": obj.author.get_full_name() or obj.author.username,
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["image"] = self._image_url(instance)
        return data

    def _image_url(self, obj):
        if not obj.image:
            return None
        request = self.context.get("request")
        try:
            url = obj.image.url
        except ValueError:
            return None
        return request.build_absolute_uri(url) if request else url

    def validate(self, attrs):
        audience_type = attrs.get(
            "audience_type", getattr(self.instance, "audience_type", None)
        )
        target_location = attrs.get(
            "target_location",
            getattr(self.instance, "target_location", ""),
        )

        if audience_type == Announcement.AudienceType.TARGETED:
            if not (target_location or "").strip():
                raise serializers.ValidationError(
                    {"target_location": "برای اطلاعیه هدفمند، طبقه یا بلوک را وارد کنید."}
                )
            attrs["target_location"] = target_location.strip()
        else:
            attrs["target_location"] = ""

        return attrs
