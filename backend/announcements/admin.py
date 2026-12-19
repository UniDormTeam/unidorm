from django.contrib import admin

from .models import Announcement


@admin.register(Announcement)
class AnnouncementAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "title",
        "organization",
        "audience_type",
        "target_location",
        "publish_at",
        "is_active",
    )
    list_filter = ("audience_type", "is_active", "organization")
    search_fields = ("title", "content")
