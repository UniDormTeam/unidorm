import django.db.models.deletion
from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [('bookings', '0003_bookingpolicy_gap_minutes')]
    operations = [
        migrations.AddField(model_name='devicestaffassignment', name='device', field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name='staff_assignments', to='bookings.organizationdevice')),
        migrations.AddField(model_name='organizationdevice', name='location', field=models.CharField(blank=True, max_length=50, null=True, verbose_name='طبقه یا بلوک')),
    ]
