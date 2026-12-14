from django.contrib import admin

from .models import (
    Organization,
    OrganizationManager,
    OrganizationMembership,
)


class OrganizationManagerInline(admin.TabularInline):
    model = OrganizationManager
    extra = 0
    autocomplete_fields = ("manager",)
    fields = (
        "manager",
        "is_active",
        "source",
        "assigned_at",
        "last_synced_at",
    )
    readonly_fields = ("assigned_at", "last_synced_at")


class OrganizationMembershipInline(admin.TabularInline):
    model = OrganizationMembership
    extra = 0
    autocomplete_fields = ("user",)
    fields = (
        "user",
        "role",
        "room_number",
        "is_active",
        "source",
        "joined_at",
        "last_synced_at",
    )
    readonly_fields = ("joined_at", "last_synced_at")


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "external_id",
        "source",
        "is_active",
        "last_synced_at",
        "created_at",
    )
    list_filter = ("is_active", "source")
    search_fields = ("name", "description", "location", "external_id")
    inlines = [
        OrganizationManagerInline,
        OrganizationMembershipInline,
    ]


@admin.register(OrganizationManager)
class OrganizationManagerAdmin(admin.ModelAdmin):
    list_display = (
        "organization",
        "manager",
        "is_active",
        "source",
        "assigned_at",
        "last_synced_at",
    )
    list_filter = ("is_active", "source", "organization")
    search_fields = (
        "organization__name",
        "manager__username",
        "manager__first_name",
        "manager__last_name",
    )
    autocomplete_fields = ("organization", "manager")


@admin.register(OrganizationMembership)
class OrganizationMembershipAdmin(admin.ModelAdmin):
    list_display = (
        "organization",
        "user",
        "role",
        "room_number",
        "is_active",
        "source",
        "last_synced_at",
    )
    list_filter = (
        "role",
        "is_active",
        "source",
        "organization",
    )
    search_fields = (
        "user__username",
        "user__first_name",
        "user__last_name",
        "room_number",
    )
    autocomplete_fields = ("organization", "user")