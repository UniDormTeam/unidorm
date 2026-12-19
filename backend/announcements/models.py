from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class Announcement(models.Model):
    """اطلاعیه‌ی یک خوابگاه.

    قرارداد با فرانت:
    - `audience_type` یکی از ALL / TARGETED است.
    - برای TARGETED، `target_location` (طبقه یا بلوک) الزامی است.
    """

    class AudienceType(models.TextChoices):
        ALL = "ALL", "همه ساکنان"
        TARGETED = "TARGETED", "هدفمند"

    title = models.CharField(max_length=200)

    content = models.TextField()

    image = models.ImageField(
        upload_to="announcements/",
        blank=True,
        null=True,
    )

    organization = models.ForeignKey(
        "organizations.Organization",
        on_delete=models.CASCADE,
        related_name="announcements",
        null=True,
        blank=True,
    )

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="announcements",
    )

    audience_type = models.CharField(
        max_length=10,
        choices=AudienceType.choices,
        default=AudienceType.ALL,
    )

    target_location = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="برای اطلاعیه‌ی هدفمند: نام طبقه یا بلوک.",
    )

    publish_at = models.DateTimeField(default=timezone.now)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)

    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-publish_at", "-created_at"]
        verbose_name = "اطلاعیه"
        verbose_name_plural = "اطلاعیه‌ها"

    def __str__(self):
        return self.title

    def clean(self):
        super().clean()

        if self.audience_type == self.AudienceType.TARGETED:
            if not (self.target_location or "").strip():
                raise ValidationError(
                    {"target_location": "برای اطلاعیه هدفمند، طبقه یا بلوک را وارد کنید."}
                )
            self.target_location = self.target_location.strip()
        else:
            self.target_location = ""
