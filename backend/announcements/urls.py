from django.urls import path

from .views import AnnouncementDetailView, AnnouncementListCreateView

app_name = "announcements"

urlpatterns = [
    path("announcements/", AnnouncementListCreateView.as_view(), name="announcement-list-create"),
    path("announcements/<int:pk>/", AnnouncementDetailView.as_view(), name="announcement-detail"),
]
