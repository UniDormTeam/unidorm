
from django.conf import settings
from django.db import models
from django.utils import timezone


class Announcement(models.Model):

    class Audience(models.TextChoices):
        ALL = "all", "همه"
        STUDENT = "student", "دانشجو"
        FACILITIES = "facilities", "مسئول تأسیسات"
        INTERNET = "internet", "مسئول اینترنت"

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

    audience = models.CharField(
        max_length=20,
        choices=Audience.choices,
        default=Audience.ALL,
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
