# Reconstructed from the original CPython 3.12 migration bytecode.
from django.core.validators import MinValueValidator
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = [('organizations', '0003_alter_organizationmembership_user')]
    operations = [
        migrations.CreateModel(
            name='ResourceType',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=100, unique=True)),
                ('description', models.TextField(blank=True)),
            ],
        ),
        migrations.CreateModel(
            name='BookingPeriod',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('start_date', models.DateField()),
                ('end_date', models.DateField()),
                ('status', models.CharField(choices=[('open', 'باز'), ('closed', 'بسته'), ('cancelled', 'لغوشده')], default='open', max_length=20)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='booking_periods', to='organizations.organization')),
                ('resource_type', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='booking_periods', to='bookings.resourcetype')),
            ],
        ),
        migrations.CreateModel(
            name='OrganizationDevice',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=100)),
                ('is_active', models.BooleanField(default=True)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='devices', to='organizations.organization')),
                ('resource_type', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='devices', to='bookings.resourcetype')),
            ],
        ),
        migrations.CreateModel(
            name='BookingSlot',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('start_datetime', models.DateTimeField()),
                ('end_datetime', models.DateTimeField()),
                ('booking_period', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='slots', to='bookings.bookingperiod')),
                ('device', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='booking_slots', to='bookings.organizationdevice')),
            ],
        ),
        migrations.CreateModel(
            name='Reservation',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('status', models.CharField(choices=[('reserved', 'رزروشده'), ('cancelled', 'لغوشده'), ('completed', 'انجام\u200cشده')], default='reserved', max_length=20)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('cancelled_at', models.DateTimeField(blank=True, null=True)),
                ('membership', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='reservations', to='organizations.organizationmembership')),
                ('slot', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='reservations', to='bookings.bookingslot')),
            ],
            options={'constraints': [models.UniqueConstraint(condition=models.Q(status='reserved'), fields=('slot',), name='unique_active_reservation_per_slot')]},
        ),
        migrations.CreateModel(
            name='DeviceStaffAssignment',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('assigned_at', models.DateTimeField(auto_now_add=True)),
                ('is_active', models.BooleanField(default=True)),
                ('membership', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='device_assignments', to='organizations.organizationmembership')),
                ('resource_type', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='staff_assignments', to='bookings.resourcetype')),
            ],
            options={'constraints': [models.UniqueConstraint(condition=models.Q(is_active=True), fields=('membership', 'resource_type'), name='unique_active_device_staff_assignment')]},
        ),
        migrations.CreateModel(
            name='BookingPolicy',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('slot_duration_minutes', models.PositiveIntegerField(validators=[MinValueValidator(1)])),
                ('max_daily_reservations', models.PositiveIntegerField(validators=[MinValueValidator(1)])),
                ('cancellation_deadline_hours', models.PositiveIntegerField(default=2, validators=[MinValueValidator(1)])),
                ('booking_open_day', models.PositiveIntegerField(default=3)),
                ('booking_open_time', models.TimeField()),
                ('is_active', models.BooleanField(default=True)),
                ('organization', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='booking_policies', to='organizations.organization')),
                ('resource_type', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='booking_policies', to='bookings.resourcetype')),
            ],
            options={'constraints': [models.UniqueConstraint(condition=models.Q(is_active=True), fields=('organization', 'resource_type'), name='unique_active_booking_policy')]},
        ),
    ]
