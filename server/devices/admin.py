from django.contrib import admin

from .models import Device, Event, ReadRequest, Reading


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ["device_id", "name", "owner", "firmware_version", "last_measured_at"]
    search_fields = ["device_id", "name"]
    # Hashes are never shown in the admin.
    exclude = ["token_hash", "claim_code_hash"]
    readonly_fields = ["last_boot_id", "last_boot_at", "last_reset_reason", "last_voltage", "last_quality",
                       "last_measured_at", "claimed_at", "created_at"]


@admin.register(Reading)
class ReadingAdmin(admin.ModelAdmin):
    list_display = ["device", "source", "measured_at", "voltage", "quality"]
    list_filter = ["source", "quality"]


@admin.register(ReadRequest)
class ReadRequestAdmin(admin.ModelAdmin):
    list_display = ["device", "request_id", "created_at", "fulfilled_at"]


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ["device", "kind", "occurred_at"]
    list_filter = ["kind"]
