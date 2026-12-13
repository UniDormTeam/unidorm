from django.contrib import admin

from .models import (
    BookingPolicy,
    BookingSlot,
    DeviceStaffAssignment,
    OrganizationDevice,
    Reservation,
    ResourceType,
)


@admin.register(ResourceType)
class ResourceTypeAdmin(admin.ModelAdmin):
    list_display = ("title", "code", "is_active")
    list_filter = ("is_active",)
    search_fields = ("title", "code")


@admin.register(BookingPolicy)
class BookingPolicyAdmin(admin.ModelAdmin):
    list_display = ("organization", "resource_type", "slot_minutes", "daily_limit", "is_active")
    list_filter = ("organization", "resource_type", "is_active")


@admin.register(OrganizationDevice)
class OrganizationDeviceAdmin(admin.ModelAdmin):
    list_display = ("name", "organization", "resource_type", "location", "is_active")
    list_filter = ("organization", "resource_type", "is_active")
    search_fields = ("name", "location", "organization__name")


@admin.register(BookingSlot)
class BookingSlotAdmin(admin.ModelAdmin):
    list_display = ("device", "date", "start_time", "end_time", "is_active")
    list_filter = ("date", "device__organization", "device__resource_type", "is_active")
    date_hierarchy = "date"


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ("slot", "student", "status", "created_at", "cancelled_by")
    list_filter = ("status", "slot__date", "slot__device__organization")
    search_fields = ("student__user__username", "student__user__first_name", "student__user__last_name")


@admin.register(DeviceStaffAssignment)
class DeviceStaffAssignmentAdmin(admin.ModelAdmin):
    list_display = ("organization", "resource_type", "membership", "location", "is_active")
    list_filter = ("organization", "resource_type", "is_active")
