from django.urls import path

from .views import (
    BookingSlotsView,
    CancelReservationView,
    CreateReservationView,
    MyReservationsView,
    OrganizationResourcesView,
    StaffCancelReservationView,
    StaffDailyReservationsView,
)

urlpatterns = [
    path("organizations/<int:organization_id>/resources/", OrganizationResourcesView.as_view(), name="booking-resources"),
    path("organizations/<int:organization_id>/resources/<int:resource_type_id>/slots/", BookingSlotsView.as_view(), name="booking-slots"),
    path("reservations/", CreateReservationView.as_view(), name="booking-create"),
    path("reservations/<int:reservation_id>/cancel/", CancelReservationView.as_view(), name="booking-cancel"),
    path("my-reservations/", MyReservationsView.as_view(), name="my-booking-reservations"),
    path("organizations/<int:organization_id>/staff/reservations/", StaffDailyReservationsView.as_view(), name="staff-daily-reservations"),
    path("staff/reservations/<int:reservation_id>/cancel/", StaffCancelReservationView.as_view(), name="staff-cancel-reservation"),
]
