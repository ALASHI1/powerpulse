from django.urls import path
from rest_framework.authtoken.views import obtain_auth_token

from . import views

urlpatterns = [
    path("auth/token", obtain_auth_token, name="auth-token"),
    path("devices/claim", views.ClaimView.as_view(), name="device-claim"),
    path("devices", views.DeviceListView.as_view(), name="device-list"),
    path("devices/<str:device_id>", views.DeviceDetailView.as_view(), name="device-detail"),
    path("devices/<str:device_id>/events", views.DeviceEventsView.as_view(), name="device-events"),
    path("devices/<str:device_id>/read-now", views.ReadNowView.as_view(), name="device-read-now"),
    path("device/boot", views.DeviceBootView.as_view(), name="device-boot"),
    path("device/reading", views.DeviceReadingView.as_view(), name="device-reading"),
]
