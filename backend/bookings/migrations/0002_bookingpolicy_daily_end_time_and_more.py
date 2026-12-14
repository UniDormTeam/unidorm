from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [('bookings', '0001_initial')]
    operations = [
        migrations.AddField(model_name='bookingpolicy', name='daily_end_time', field=models.TimeField(default='22:00')),
        migrations.AddField(model_name='bookingpolicy', name='daily_start_time', field=models.TimeField(default='08:00')),
    ]
