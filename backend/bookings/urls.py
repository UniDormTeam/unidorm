# from django.urls import path

# from .views import (
#     BookingSlotsView,
#     CancelReservationView,
#     CreateReservationView,
#     MyReservationsView,
#     OrganizationResourcesView,
#     StaffCancelReservationView,
#     StaffDailyReservationsView,
# )

# urlpatterns = [
#     path("organizations/<int:organization_id>/resources/", OrganizationResourcesView.as_view(), name="booking-resources"),
#     path("organizations/<int:organization_id>/resources/<int:resource_type_id>/slots/", BookingSlotsView.as_view(), name="booking-slots"),
#     path("reservations/", CreateReservationView.as_view(), name="booking-create"),
#     path("reservations/<int:reservation_id>/cancel/", CancelReservationView.as_view(), name="booking-cancel"),
#     path("my-reservations/", MyReservationsView.as_view(), name="my-booking-reservations"),
#     path("organizations/<int:organization_id>/staff/reservations/", StaffDailyReservationsView.as_view(), name="staff-daily-reservations"),
#     path("staff/reservations/<int:reservation_id>/cancel/", StaffCancelReservationView.as_view(), name="staff-cancel-reservation"),
# ]


from django.urls import path

from .views import (
    BookingSlotsView,
    CancelReservationView,
    CreateReservationView,
    MyReservationsView,
    MyResponsibilitiesView,
    OrganizationResourceDetailView,
    OrganizationResourcesView,
    StaffAssignmentDeactivateView,
    StaffAssignmentListCreateView,
    StaffCancelReservationView,
    StaffDailyReservationsView,
)

urlpatterns = [
    # منابع و دستگاه‌های خوابگاه
    path(
        "organizations/<int:organization_id>/resources/",
        OrganizationResourcesView.as_view(),
        name="booking-resources",
    ),

    # ویرایش / فعال‌سازی / حذف یک دستگاه مشخص
    path(
        "organizations/<int:organization_id>/resources/<int:device_id>/",
        OrganizationResourceDetailView.as_view(),
        name="booking-resource-detail",
    ),

    # سانس‌های یک دستگاه مشخص
    path(
        "organizations/<int:organization_id>/resources/<int:device_id>/slots/",
        BookingSlotsView.as_view(),
        name="booking-slots",
    ),

    # مسئولان رزرو (مدیر خوابگاه)
    path(
        "organizations/<int:organization_id>/staff-assignments/",
        StaffAssignmentListCreateView.as_view(),
        name="staff-assignments",
    ),
    path(
        "organizations/<int:organization_id>/staff-assignments/<int:assignment_id>/deactivate/",
        StaffAssignmentDeactivateView.as_view(),
        name="staff-assignment-deactivate",
    ),

    # مسئولیت‌های کاربر جاری (پنل مسئول)
    path(
        "organizations/<int:organization_id>/my-responsibilities/",
        MyResponsibilitiesView.as_view(),
        name="my-responsibilities",
    ),
    path(
        "organizations/<int:organization_id>/staff-reservations/",
        StaffDailyReservationsView.as_view(),
        name="staff-reservations-frontend",
    ),
    path(
        "organizations/<int:organization_id>/staff-reservations/<int:reservation_id>/cancel/",
        StaffCancelReservationView.as_view(),
        name="staff-reservations-cancel-frontend",
    ),

    # ثبت رزرو با شناسه سانس در URL (قرارداد فرانت)
    path(
        "organizations/reservations/<int:slot_id>/",
        CreateReservationView.as_view(),
        name="booking-create-frontend",
    ),

    # مسیر قبلی ثبت رزرو
    path(
        "reservations/",
        CreateReservationView.as_view(),
        name="booking-create",
    ),

    # لغو رزرو
    path(
        "reservations/<int:reservation_id>/cancel/",
        CancelReservationView.as_view(),
        name="booking-cancel",
    ),

    # مسیر مورد انتظار فرانت برای لغو رزرو
    path(
        "organizations/reservations/<int:reservation_id>/cancel/",
        CancelReservationView.as_view(),
        name="booking-cancel-frontend",
    ),

    # رزروهای دانشجو
    path(
        "my-reservations/",
        MyReservationsView.as_view(),
        name="my-booking-reservations",
    ),

    # مسیر مورد انتظار فرانت
    path(
        "organizations/my-reservations/",
        MyReservationsView.as_view(),
        name="my-booking-reservations-frontend",
    ),

    # رزروهای مسئول
    path(
        "organizations/<int:organization_id>/staff/reservations/",
        StaffDailyReservationsView.as_view(),
        name="staff-daily-reservations",
    ),

    path(
        "staff/reservations/<int:reservation_id>/cancel/",
        StaffCancelReservationView.as_view(),
        name="staff-cancel-reservation",
    ),
]

