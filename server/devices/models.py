from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models

DEVICE_ID_VALIDATOR = RegexValidator(r"^PP-\d{6}$", "Expected a device id like PP-000001.")

QUALITY_CHOICES = [
    ("estimated", "Estimated"),
    ("out_of_range", "Out of range"),
    ("saturated", "Saturated"),
    ("invalid", "Invalid"),
    ("no_reading", "No reading"),
]

RESET_REASON_CHOICES = [
    ("power_on", "Power on"),
    ("software", "Software reset"),
    ("watchdog", "Watchdog"),
    ("brownout", "Brownout"),
    ("other", "Other"),
]

EVENT_KIND_CHOICES = [
    ("DEVICE_CLAIMED", "Device claimed"),
    ("POWER_RESTORATION_CANDIDATE", "Power may be back"),
    ("FIRMWARE_CHANGED", "Firmware changed"),
]


class Device(models.Model):
    device_id = models.CharField(max_length=9, unique=True, validators=[DEVICE_ID_VALIDATOR])
    name = models.CharField(max_length=40, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="devices",
    )
    # SHA-256 of the device token. The token itself is shown once, at provisioning.
    token_hash = models.CharField(max_length=64)
    # Django password hash of the claim code (salted PBKDF2, slow by design).
    claim_code_hash = models.CharField(max_length=128, blank=True)
    claim_expires_at = models.DateTimeField(null=True, blank=True)
    claimed_at = models.DateTimeField(null=True, blank=True)

    firmware_version = models.CharField(max_length=32, blank=True)
    # Random id the firmware generates on each boot. Repeated uploads of one boot are ignored.
    last_boot_id = models.CharField(max_length=64, blank=True)
    last_boot_at = models.DateTimeField(null=True, blank=True)
    last_reset_reason = models.CharField(max_length=20, blank=True, choices=RESET_REASON_CHOICES)

    # Denormalised latest reading, so the app's main screen is one row read.
    last_voltage = models.FloatField(null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(400)])
    last_quality = models.CharField(max_length=20, blank=True, choices=QUALITY_CHOICES)
    last_measured_at = models.DateTimeField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.device_id


class Reading(models.Model):
    SOURCE_CHOICES = [("boot", "Boot"), ("on_demand", "Requested by user")]

    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="readings")
    source = models.CharField(max_length=10, choices=SOURCE_CHOICES)
    measured_at = models.DateTimeField()
    voltage = models.FloatField(null=True, blank=True, validators=[MinValueValidator(0), MaxValueValidator(400)])
    quality = models.CharField(max_length=20, choices=QUALITY_CHOICES)
    request_id = models.CharField(max_length=64, blank=True)

    class Meta:
        # A retried upload of the same measurement must not create a second row.
        constraints = [models.UniqueConstraint(fields=["device", "measured_at"], name="unique_reading_per_time")]
        indexes = [models.Index(fields=["device", "-measured_at"])]
        ordering = ["-measured_at"]


class ReadRequest(models.Model):
    """A user's "read now" request, waiting for the device to answer."""

    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="read_requests")
    request_id = models.CharField(max_length=64, unique=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)
    fulfilled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["device", "-created_at"])]


class Event(models.Model):
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="events")
    # Deterministic id; the unique constraint makes repeated writes idempotent.
    event_id = models.CharField(max_length=160, unique=True)
    kind = models.CharField(max_length=40, choices=EVENT_KIND_CHOICES)
    occurred_at = models.DateTimeField()
    detail = models.TextField()

    class Meta:
        ordering = ["-occurred_at"]
