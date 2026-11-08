from rest_framework import serializers

from .models import DEVICE_ID_VALIDATOR, QUALITY_CHOICES, RESET_REASON_CHOICES, Device, Event
from .services import is_stale

CLAIM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no I, O, 0, 1
MEASURING_QUALITIES = {"estimated", "out_of_range"}


def _check_voltage_and_quality(attrs: dict) -> dict:
    """A voltage is present exactly when the quality says a measurement was taken."""
    voltage = attrs.get("voltage")
    quality = attrs["quality"]
    if quality in MEASURING_QUALITIES and voltage is None:
        raise serializers.ValidationError({"voltage": f"Quality '{quality}' needs a voltage."})
    if quality not in MEASURING_QUALITIES and voltage is not None:
        raise serializers.ValidationError({"voltage": f"Quality '{quality}' must not include a voltage."})
    return attrs


class ClaimSerializer(serializers.Serializer):
    device_id = serializers.CharField(max_length=9, validators=[DEVICE_ID_VALIDATOR])
    claim_code = serializers.RegexField(rf"^[{CLAIM_CODE_ALPHABET}]{{8}}$", max_length=8)
    display_name = serializers.CharField(max_length=40, trim_whitespace=True)


class BootSerializer(serializers.Serializer):
    boot_id = serializers.CharField(min_length=8, max_length=64)
    firmware_version = serializers.RegexField(r"^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$", max_length=32)
    reset_reason = serializers.ChoiceField(choices=[c for c, _ in RESET_REASON_CHOICES])
    voltage = serializers.FloatField(min_value=0, max_value=400, allow_null=True, required=False, default=None)
    quality = serializers.ChoiceField(choices=[c for c, _ in QUALITY_CHOICES])

    def validate(self, attrs):
        return _check_voltage_and_quality(attrs)


class ReadingReplySerializer(serializers.Serializer):
    request_id = serializers.CharField(min_length=8, max_length=64)
    voltage = serializers.FloatField(min_value=0, max_value=400, allow_null=True, required=False, default=None)
    quality = serializers.ChoiceField(choices=[c for c, _ in QUALITY_CHOICES])

    def validate(self, attrs):
        return _check_voltage_and_quality(attrs)


class DeviceSerializer(serializers.ModelSerializer):
    """Read model for the app. Power, connectivity, and staleness are separate fields."""

    voltage = serializers.FloatField(source="last_voltage", read_only=True)
    quality = serializers.CharField(source="last_quality", read_only=True)
    measured_at = serializers.DateTimeField(source="last_measured_at", read_only=True)
    is_stale = serializers.SerializerMethodField()

    class Meta:
        model = Device
        fields = [
            "device_id",
            "name",
            "firmware_version",
            "last_boot_at",
            "last_reset_reason",
            "voltage",
            "quality",
            "measured_at",
            "is_stale",
        ]

    def get_is_stale(self, obj: Device) -> bool:
        return is_stale(obj)


class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = Event
        fields = ["event_id", "kind", "occurred_at", "detail"]
