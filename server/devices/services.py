"""Business rules. Views handle HTTP; this module handles what happens to the data."""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone

from . import mqtt
from .models import Device, Event, ReadRequest, Reading

logger = logging.getLogger("powerpulse")

CLAIM_TTL_DAYS = 365


class ServiceError(Exception):
    """A rule was violated. `status` is the HTTP status the view should return."""

    def __init__(self, code: str, message: str, status: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_device_token(device_id: str) -> str:
    # "<device_id>.<secret>": the id lets the server find the row; the secret is 256 bits.
    return f"{device_id}.{secrets.token_urlsafe(32)}"


def provision_device(device_id: str, claim_code: str) -> str:
    """Factory step. Returns the device token; it is never stored in plain text."""
    token = new_device_token(device_id)
    Device.objects.create(
        device_id=device_id,
        token_hash=hash_token(token),
        claim_code_hash=make_password(claim_code),
        claim_expires_at=timezone.now() + timedelta(days=CLAIM_TTL_DAYS),
    )
    return token


def claim_device(user, device_id: str, claim_code: str, name: str) -> Device:
    # Wrong and unknown devices get the same answer, so ids can't be enumerated.
    with transaction.atomic():
        device = Device.objects.select_for_update().filter(device_id=device_id).first()
        if device is None or not device.claim_code_hash:
            if device is not None and device.owner_id is not None:
                raise ServiceError("DEVICE_ALREADY_CLAIMED", "This device already has an owner.", 409)
            raise ServiceError("CLAIM_INVALID", "Claim code is not valid for this device.", 400)

        if not check_password(claim_code, device.claim_code_hash):
            raise ServiceError("CLAIM_INVALID", "Claim code is not valid for this device.", 400)
        if device.owner_id is not None:
            raise ServiceError("DEVICE_ALREADY_CLAIMED", "This device already has an owner.", 409)
        if device.claim_expires_at and timezone.now() > device.claim_expires_at:
            raise ServiceError("CLAIM_EXPIRED", "This claim code has expired.", 410)

        device.owner = user
        device.name = name
        device.claim_code_hash = ""
        device.claimed_at = timezone.now()
        device.save(update_fields=["owner", "name", "claim_code_hash", "claimed_at"])

    emit_event(device, f"{device.device_id}:DEVICE_CLAIMED:{device.claimed_at.isoformat()}",
               "DEVICE_CLAIMED", "Device added to your account.")
    return device


def authenticate_device_token(token: str) -> Device | None:
    device_id, _, secret = token.partition(".")
    if not device_id or not secret:
        return None
    device = Device.objects.filter(device_id=device_id).first()
    if device is None:
        return None
    if not hmac.compare_digest(device.token_hash, hash_token(token)):
        return None
    return device


@dataclass(frozen=True)
class BootResult:
    duplicate: bool
    power_restored_candidate: bool


def record_boot(device: Device, *, boot_id: str, firmware_version: str, reset_reason: str,
                voltage: float | None, quality: str) -> BootResult:
    """Called once when the device starts up. Reads the voltage once, at boot."""
    with transaction.atomic():
        device = Device.objects.select_for_update().get(pk=device.pk)
        if device.last_boot_id == boot_id:
            return BootResult(duplicate=True, power_restored_candidate=False)

        now = timezone.now()
        previous_firmware = device.firmware_version
        device.last_boot_id = boot_id
        device.last_boot_at = now
        device.last_reset_reason = reset_reason
        device.firmware_version = firmware_version
        device.save()

        _store_reading(device, source="boot", measured_at=now, voltage=voltage, quality=quality)

    stamp = now.isoformat()
    if previous_firmware and previous_firmware != firmware_version:
        emit_event(device, f"{device.device_id}:FIRMWARE_CHANGED:{boot_id}", "FIRMWARE_CHANGED",
                   f"Firmware changed from {previous_firmware} to {firmware_version}.")

    # Only a power-on reset means the mains came back. Watchdog or software resets are crashes.
    restored = reset_reason == "power_on"
    if restored:
        emit_event(
            device,
            f"{device.device_id}:POWER_RESTORATION_CANDIDATE:{boot_id}",
            "POWER_RESTORATION_CANDIDATE",
            "The device powered up. Public power is probably available, but this is not confirmed.",
        )
    logger.info("boot device=%s reset=%s at=%s", device.device_id, reset_reason, stamp)
    return BootResult(duplicate=False, power_restored_candidate=restored)


def request_read_now(user, device: Device) -> ReadRequest:
    """A user asks for a fresh reading. The device answers over its own HTTPS call."""
    min_gap = timedelta(seconds=settings.READ_NOW_MIN_INTERVAL_SECONDS)
    last = device.read_requests.order_by("-created_at").first()
    if last is not None and timezone.now() - last.created_at < min_gap:
        raise ServiceError("TOO_SOON", "A reading was requested a moment ago. Try again shortly.", 429)

    read_request = ReadRequest.objects.create(
        device=device,
        request_id=uuid.uuid4().hex,
        requested_by=user,
    )
    try:
        mqtt.publish_command(device.device_id, {"type": "read_now", "request_id": read_request.request_id})
    except mqtt.BrokerUnavailable as exc:
        read_request.delete()
        raise ServiceError("BROKER_UNAVAILABLE", "Could not reach the device right now.", 503) from exc
    return read_request


def record_on_demand_reading(device: Device, *, request_id: str, voltage: float | None, quality: str) -> bool:
    """Returns False if this request was already answered (a retry)."""
    with transaction.atomic():
        read_request = (
            ReadRequest.objects.select_for_update()
            .filter(device=device, request_id=request_id)
            .first()
        )
        if read_request is None:
            raise ServiceError("UNKNOWN_REQUEST", "No pending read request with that id.", 404)
        if read_request.fulfilled_at is not None:
            return False

        now = timezone.now()
        read_request.fulfilled_at = now
        read_request.save(update_fields=["fulfilled_at"])
        _store_reading(device, source="on_demand", measured_at=now, voltage=voltage, quality=quality,
                       request_id=request_id)
    return True


def _store_reading(device: Device, *, source: str, measured_at, voltage, quality, request_id: str = "") -> None:
    Reading.objects.create(
        device=device,
        source=source,
        measured_at=measured_at,
        voltage=voltage,
        quality=quality,
        request_id=request_id,
    )
    device.last_voltage = voltage
    device.last_quality = quality
    device.last_measured_at = measured_at
    device.save(update_fields=["last_voltage", "last_quality", "last_measured_at"])


def emit_event(device: Device, event_id: str, kind: str, detail: str) -> None:
    """Writes an event once (keyed by event_id) and hands it to the notifier."""
    event, created = Event.objects.get_or_create(
        event_id=event_id,
        defaults={"device": device, "kind": kind, "occurred_at": timezone.now(), "detail": detail},
    )
    if created:
        notify(event)


def notify(event: Event) -> None:
    # Placeholder: push notifications (FCM/APNs) are not wired up yet.
    logger.info("notify device=%s kind=%s detail=%s", event.device.device_id, event.kind, event.detail)


def is_stale(device: Device) -> bool:
    if device.last_measured_at is None:
        return True
    age = timezone.now() - device.last_measured_at
    return age > timedelta(seconds=settings.READING_STALE_AFTER_SECONDS)
