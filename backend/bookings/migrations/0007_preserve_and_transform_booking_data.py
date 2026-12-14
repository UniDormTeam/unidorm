from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
from django.utils import timezone


def forwards_copy_legacy_data(apps, schema_editor):
    """Copy legacy values into the new columns before any old column is dropped."""
    alias = schema_editor.connection.alias

    ResourceType = apps.get_model("bookings", "ResourceType")
    BookingSlot = apps.get_model("bookings", "BookingSlot")
    DeviceStaffAssignment = apps.get_model("bookings", "DeviceStaffAssignment")
    OrganizationDevice = apps.get_model("bookings", "OrganizationDevice")

    # Preserve the old display name as title and assign stable machine-readable codes.
    code_map = {
        "washing machine": "washing_machine",
        "ماشین لباسشویی خوابگاه": "washing_machine",
        "ماشین لباسشویی": "washing_machine",
        "vacuum cleaner": "vacuum_cleaner",
        "جاروبرقی خوابگاه": "vacuum_cleaner",
        "جاروبرقی": "vacuum_cleaner",
    }
    for resource in ResourceType.objects.using(alias).all().iterator():
        normalized = (resource.title or "").strip().casefold()
        code = code_map.get(normalized)
        if not code:
            raise RuntimeError(
                f"Unknown legacy ResourceType name {resource.title!r} (id={resource.pk}); "
                "migration stopped to avoid assigning an incorrect resource code."
            )
        resource.code = code
        resource.save(update_fields=["code"], using=alias)

    # Convert the old UTC-aware datetimes to the project's local date and clock time.
    # With USE_TZ=True, PostgreSQL/Django returns aware values and localtime applies
    # settings.TIME_ZONE (Asia/Tehran in this project).
    for slot in BookingSlot.objects.using(alias).all().iterator():
        start = slot.start_datetime
        end = slot.end_datetime
        if timezone.is_aware(start):
            start = timezone.localtime(start)
        if timezone.is_aware(end):
            end = timezone.localtime(end)
        slot.date = start.date()
        slot.start_time = start.time().replace(tzinfo=None)
        slot.end_time = end.time().replace(tzinfo=None)
        # The old schema had no slot-creation timestamp. Record the migration-time
        # timestamp as the only honest available value; do not invent a past date.
        slot.created_at = timezone.now()
        slot.is_active = True
        slot.save(
            update_fields=["date", "start_time", "end_time", "created_at", "is_active"],
            using=alias,
        )

    # The old device table allowed NULL locations. The new model uses blank strings.
    OrganizationDevice.objects.using(alias).filter(location__isnull=True).update(location="")
    OrganizationDevice.objects.using(alias).filter(created_at__isnull=True).update(created_at=timezone.now())


    # The old staff assignment stored an optional device, not an organization/location.
    # Derive organization from membership and location from the assigned device.
    for assignment in DeviceStaffAssignment.objects.using(alias).select_related("membership", "device").all().iterator():
        membership_org_id = assignment.membership.organization_id
        device_org_id = assignment.device.organization_id if assignment.device_id else None
        if membership_org_id is None:
            raise RuntimeError(
                f"DeviceStaffAssignment id={assignment.pk} has a membership without organization."
            )
        if device_org_id is not None and device_org_id != membership_org_id:
            raise RuntimeError(
                f"DeviceStaffAssignment id={assignment.pk}: membership and device belong to different organizations."
            )
        assignment.organization_id = membership_org_id
        assignment.location = (assignment.device.location or "") if assignment.device_id else ""
        assignment.save(update_fields=["organization", "location"], using=alias)

    # Flush pending PostgreSQL constraint trigger events before schema changes.
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")

def backwards_forbidden(apps, schema_editor):
    raise RuntimeError(
        "This data migration is intentionally irreversible: the old schema is removed "
        "after its values are transferred. Restore the database backup to roll back."
    )


class Migration(migrations.Migration):
    dependencies = [
        ("bookings", "0006_reservation_cancelled_by"),
        ("organizations", "0004_membership_role_room_active"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Remove old constraints before renaming/changing the fields they reference.
        migrations.RemoveConstraint(
            model_name="bookingpolicy", name="unique_active_booking_policy"
        ),
        migrations.RemoveConstraint(
            model_name="devicestaffassignment", name="unique_active_device_staff_assignment"
        ),
        migrations.RemoveConstraint(
            model_name="reservation", name="unique_active_reservation_per_slot"
        ),

        # Keep old policy values by renaming columns rather than dropping/recreating them.
        migrations.RenameField("bookingpolicy", "slot_duration_minutes", "slot_minutes"),
        migrations.RenameField("bookingpolicy", "max_daily_reservations", "daily_limit"),
        migrations.RenameField("bookingpolicy", "booking_open_day", "booking_days_ahead"),
        migrations.RenameField("bookingpolicy", "cancellation_deadline_hours", "cancel_deadline_hours"),
        migrations.RenameField("bookingpolicy", "daily_end_time", "closing_time"),
        migrations.RenameField("bookingpolicy", "daily_start_time", "opening_time"),
        migrations.RenameField("resourcetype", "name", "title"),
        migrations.RenameField("reservation", "membership", "student"),

        # New destination columns are nullable temporarily; the data step fills them.
        migrations.AddField(
            model_name="resourcetype", name="code",
            field=models.CharField(max_length=30, null=True, blank=True),
        ),
        migrations.AddField(
            model_name="resourcetype", name="is_active",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="bookingslot", name="date",
            field=models.DateField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="bookingslot", name="start_time",
            field=models.TimeField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="bookingslot", name="end_time",
            field=models.TimeField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="bookingslot", name="is_active",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="bookingslot", name="created_at",
            field=models.DateTimeField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="organizationdevice", name="created_at",
            field=models.DateTimeField(null=True, blank=True),
        ),
        migrations.AddField(
            model_name="devicestaffassignment", name="organization",
            field=models.ForeignKey(
                to="organizations.organization", null=True, blank=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="booking_staff_assignments",
            ),
        ),
        migrations.AddField(
            model_name="devicestaffassignment", name="location",
            field=models.CharField(max_length=100, blank=True, default=""),
        ),

        migrations.RunPython(forwards_copy_legacy_data, backwards_forbidden),

        # Enforce the final non-null schema only after every existing row was copied.
        migrations.AlterField(
            model_name="resourcetype", name="code",
            field=models.CharField(
                max_length=30,
                choices=[("washing_machine", "ماشین لباسشویی"), ("vacuum_cleaner", "جاروبرقی")],
                unique=True,
            ),
        ),
        migrations.AlterField(
            model_name="resourcetype", name="title",
            field=models.CharField(max_length=100),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="booking_open_time",
            field=models.TimeField(default="08:00"),
        ),
        migrations.AlterField(
            model_name="bookingslot", name="date", field=models.DateField(),
        ),
        migrations.AlterField(
            model_name="bookingslot", name="start_time", field=models.TimeField(),
        ),
        migrations.AlterField(
            model_name="bookingslot", name="end_time", field=models.TimeField(),
        ),
        migrations.AlterField(
            model_name="bookingslot", name="created_at", field=models.DateTimeField(auto_now_add=True),
        ),
        migrations.AlterField(
            model_name="organizationdevice", name="created_at", field=models.DateTimeField(auto_now_add=True),
        ),
        migrations.AlterField(
            model_name="devicestaffassignment", name="organization",
            field=models.ForeignKey(
                to="organizations.organization", on_delete=django.db.models.deletion.CASCADE,
                related_name="booking_staff_assignments",
            ),
        ),

        # Remove obsolete columns only after their values have been transferred.
        migrations.RemoveField("bookingslot", "start_datetime"),
        migrations.RemoveField("bookingslot", "end_datetime"),
        migrations.RemoveField("devicestaffassignment", "device"),


        # Match the final model field definitions and related names.
        migrations.AlterField(
            model_name="bookingpolicy", name="slot_minutes",
            field=models.PositiveSmallIntegerField(default=45),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="daily_limit",
            field=models.PositiveSmallIntegerField(default=2),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="booking_days_ahead",
            field=models.PositiveSmallIntegerField(default=3),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="cancel_deadline_hours",
            field=models.PositiveSmallIntegerField(default=2),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="gap_minutes",
            field=models.PositiveSmallIntegerField(default=5),
        ),
        migrations.AlterField(
            model_name="bookingpolicy", name="resource_type",
            field=models.ForeignKey(
                to="bookings.resourcetype", on_delete=django.db.models.deletion.PROTECT,
                related_name="policies",
            ),
        ),
        migrations.AlterField(
            model_name="bookingslot", name="device",
            field=models.ForeignKey(
                to="bookings.organizationdevice", on_delete=django.db.models.deletion.CASCADE,
                related_name="slots",
            ),
        ),
        migrations.AlterField(
            model_name="organizationdevice", name="location",
            field=models.CharField(
                max_length=100, blank=True,
                help_text="برای جاروبرقی، شماره طبقه یا بلوک؛ برای لباسشویی خالی بماند.",
            ),
        ),
        migrations.AlterField(
            model_name="organizationdevice", name="organization",
            field=models.ForeignKey(
                to="organizations.organization", on_delete=django.db.models.deletion.CASCADE,
                related_name="booking_devices",
            ),
        ),
        migrations.AlterField(
            model_name="devicestaffassignment", name="membership",
            field=models.ForeignKey(
                to="organizations.organizationmembership", on_delete=django.db.models.deletion.CASCADE,
                related_name="booking_staff_assignments", limit_choices_to={"role": "facilities"},
            ),
        ),
        migrations.AlterField(
            model_name="devicestaffassignment", name="resource_type",
            field=models.ForeignKey(
                to="bookings.resourcetype", on_delete=django.db.models.deletion.PROTECT,
                related_name="staff_assignments",
            ),
        ),
        migrations.AlterField(
            model_name="devicestaffassignment", name="location",
            field=models.CharField(
                max_length=100, blank=True,
                help_text="برای مسئول لباسشویی خالی؛ برای مسئول جاروبرقی طبقه/بلوک مربوطه.",
            ),
        ),
        migrations.AlterField(
            model_name="reservation", name="student",
            field=models.ForeignKey(
                to="organizations.organizationmembership", on_delete=django.db.models.deletion.PROTECT,
                related_name="reservations", limit_choices_to={"role": "student"},
            ),
        ),
        migrations.AlterField(
            model_name="reservation", name="cancelled_by",
            field=models.ForeignKey(
                to=settings.AUTH_USER_MODEL, null=True, blank=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="cancelled_booking_reservations",
            ),
        ),
        migrations.AlterField(
            model_name="reservation", name="status",
            field=models.CharField(
                max_length=12,
                choices=[
                    ("reserved", "رزروشده"), ("cancelled", "لغوشده"),
                    ("completed", "انجام‌شده"), ("no_show", "عدم مراجعه"),
                ],
                default="reserved",
            ),
        ),

        # Final model options, indexes, and constraints.
        migrations.AlterModelOptions(
            name="bookingslot", options={"ordering": ("date", "start_time")},
        ),
        migrations.AlterModelOptions(
            name="organizationdevice",
            options={"ordering": ("organization_id", "resource_type_id", "name")},
        ),
        migrations.AlterModelOptions(
            name="reservation", options={"ordering": ("-created_at",)},
        ),
        migrations.AddIndex(
            model_name="bookingslot",
            index=models.Index(fields=["device", "date", "is_active"], name="bookings_bo_device__874625_idx"),
        ),
        migrations.AddIndex(
            model_name="reservation",
            index=models.Index(fields=["status", "created_at"], name="bookings_re_status_6b3657_idx"),
        ),
        migrations.AddConstraint(
            model_name="bookingpolicy",
            constraint=models.UniqueConstraint(fields=("organization", "resource_type"), name="unique_org_resource_booking_policy"),
        ),
        migrations.AddConstraint(
            model_name="bookingpolicy",
            constraint=models.CheckConstraint(condition=models.Q(("slot_minutes__gt", 0)), name="booking_slot_minutes_positive"),
        ),
        migrations.AddConstraint(
            model_name="bookingpolicy",
            constraint=models.CheckConstraint(condition=models.Q(("daily_limit__gt", 0)), name="booking_daily_limit_positive"),
        ),
        migrations.AddConstraint(
            model_name="bookingslot",
            constraint=models.UniqueConstraint(fields=("device", "date", "start_time"), name="unique_device_slot_start"),
        ),
        migrations.AddConstraint(
            model_name="bookingslot",
            constraint=models.CheckConstraint(condition=models.Q(("end_time__gt", models.F("start_time"))), name="booking_slot_end_after_start"),
        ),
        migrations.AddConstraint(
            model_name="devicestaffassignment",
            constraint=models.UniqueConstraint(fields=("organization", "resource_type", "membership", "location"), name="unique_booking_staff_assignment"),
        ),
        migrations.AddConstraint(
            model_name="organizationdevice",
            constraint=models.UniqueConstraint(fields=("organization", "resource_type", "name"), name="unique_named_device_in_org"),
        ),
        migrations.AddConstraint(
            model_name="reservation",
            constraint=models.UniqueConstraint(condition=models.Q(("status", "reserved")), fields=("slot",), name="one_active_reservation_per_slot"),
        ),
    ]
