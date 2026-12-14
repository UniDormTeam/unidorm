from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [('bookings', '0002_bookingpolicy_daily_end_time_and_more')]
    operations = [migrations.AddField(model_name='bookingpolicy', name='gap_minutes', field=models.PositiveIntegerField(default=0))]
