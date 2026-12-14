import django.db.models.deletion
from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [
        ('bookings', '0004_devicestaffassignment_device_and_more'),
        ('organizations', '0003_alter_organizationmembership_user'),
    ]
    operations = [migrations.AlterField(model_name='devicestaffassignment', name='membership', field=models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='device_staff_assignments', to='organizations.organizationmembership'))]
