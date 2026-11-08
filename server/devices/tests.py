from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from devices import mqtt, services
from devices.models import Device, Event, ReadRequest, Reading

User = get_user_model()
DEVICE_ID = "PP-000001"
CLAIM = "PULSE234"
BOOT = {"firmware_version": "1.0.0", "quality": "estimated", "voltage": 231.4, "reset_reason": "power_on"}


class Base(TestCase):
    def setUp(self):
        cache.clear()  # DRF throttles use the cache; keep tests independent
        self.alice = User.objects.create_user("alice", password="x-pass-123")
        self.bob = User.objects.create_user("bob", password="x-pass-123")
        self.token = services.provision_device(DEVICE_ID, CLAIM)
        self.device = Device.objects.get(device_id=DEVICE_ID)

    def as_user(self, user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def as_device(self, token=None):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Device {token or self.token}")
        return client

    def claim_for(self, user):
        return self.as_user(user).post(
            "/v1/devices/claim",
            {"device_id": DEVICE_ID, "claim_code": CLAIM, "display_name": "Home Power"},
            format="json",
        )


class ClaimTests(Base):
    def test_correct_code_claims_device(self):
        res = self.claim_for(self.alice)
        self.assertEqual(res.status_code, 201)
        self.device.refresh_from_db()
        self.assertEqual(self.device.owner, self.alice)
        self.assertEqual(self.device.name, "Home Power")
        self.assertEqual(self.device.claim_code_hash, "")

    def test_wrong_code_is_rejected(self):
        res = self.as_user(self.alice).post(
            "/v1/devices/claim",
            {"device_id": DEVICE_ID, "claim_code": "ABCD2345", "display_name": "x"},
            format="json",
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["error"]["code"], "CLAIM_INVALID")

    def test_unknown_device_gives_same_error_as_wrong_code(self):
        res = self.as_user(self.alice).post(
            "/v1/devices/claim",
            {"device_id": "PP-999999", "claim_code": CLAIM, "display_name": "x"},
            format="json",
        )
        self.assertEqual(res.data["error"]["code"], "CLAIM_INVALID")

    def test_second_user_cannot_claim(self):
        self.claim_for(self.alice)
        res = self.claim_for(self.bob)
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["error"]["code"], "DEVICE_ALREADY_CLAIMED")

    def test_expired_code_is_rejected(self):
        Device.objects.filter(pk=self.device.pk).update(claim_expires_at=timezone.now() - timedelta(seconds=1))
        res = self.claim_for(self.alice)
        self.assertEqual(res.status_code, 410)
        self.assertEqual(res.data["error"]["code"], "CLAIM_EXPIRED")

    def test_claim_code_is_stored_hashed(self):
        self.assertNotIn(CLAIM, self.device.claim_code_hash)
        self.assertNotEqual(self.device.claim_code_hash, "")

    def test_claim_is_recorded_as_event(self):
        self.claim_for(self.alice)
        self.assertTrue(Event.objects.filter(device=self.device, kind="DEVICE_CLAIMED").exists())


class OwnershipTests(Base):
    def test_other_users_device_looks_like_it_does_not_exist(self):
        self.claim_for(self.alice)
        res = self.as_user(self.bob).get(f"/v1/devices/{DEVICE_ID}")
        self.assertEqual(res.status_code, 404)

    def test_list_only_returns_own_devices(self):
        self.claim_for(self.alice)
        self.assertEqual(len(self.as_user(self.alice).get("/v1/devices").data["devices"]), 1)
        self.assertEqual(self.as_user(self.bob).get("/v1/devices").data["devices"], [])

    def test_anonymous_user_is_rejected(self):
        res = APIClient().get("/v1/devices")
        self.assertEqual(res.status_code, 401)
        self.assertEqual(res.data["error"]["code"], "UNAUTHENTICATED")


class DeviceAuthTests(Base):
    def test_missing_credentials_rejected(self):
        res = APIClient().post("/v1/device/boot", BOOT | {"boot_id": "boot-00000001"}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_wrong_secret_rejected(self):
        res = self.as_device(token=DEVICE_ID + ".not-the-secret").post(
            "/v1/device/boot", BOOT | {"boot_id": "boot-00000001"}, format="json")
        self.assertEqual(res.status_code, 401)

    def test_user_session_cannot_act_as_device(self):
        client = self.as_user(self.alice)
        res = client.post("/v1/device/boot", BOOT | {"boot_id": "boot-00000001"}, format="json")
        self.assertIn(res.status_code, (401, 403))

    def test_device_token_only_stored_as_hash(self):
        self.assertNotIn(self.token, self.device.token_hash)
        self.assertEqual(len(self.device.token_hash), 64)


class BootTests(Base):
    def boot(self, boot_id="boot-00000001", **overrides):
        return self.as_device().post("/v1/device/boot", BOOT | {"boot_id": boot_id} | overrides, format="json")

    def test_boot_stores_reading_and_updates_latest(self):
        res = self.boot()
        self.assertEqual(res.status_code, 202)
        self.device.refresh_from_db()
        self.assertEqual(self.device.last_voltage, 231.4)
        self.assertEqual(self.device.last_reset_reason, "power_on")
        self.assertEqual(Reading.objects.filter(device=self.device, source="boot").count(), 1)

    def test_repeated_upload_of_same_boot_is_ignored(self):
        self.boot("boot-00000001")
        res = self.boot("boot-00000001")
        self.assertEqual(res.data["accepted"], False)
        self.assertEqual(Reading.objects.filter(device=self.device).count(), 1)

    def test_power_on_boot_creates_one_restoration_candidate(self):
        self.boot("boot-00000001")
        self.boot("boot-00000002")
        candidates = Event.objects.filter(device=self.device, kind="POWER_RESTORATION_CANDIDATE")
        self.assertEqual(candidates.count(), 2)  # one per power-on boot, never "confirmed"
        self.assertIn("not confirmed", candidates.first().detail)

    def test_crash_reset_does_not_claim_power_restored(self):
        self.boot("boot-00000001", reset_reason="watchdog")
        self.assertFalse(Event.objects.filter(kind="POWER_RESTORATION_CANDIDATE").exists())

    def test_firmware_change_is_recorded_once(self):
        self.boot("boot-00000001", firmware_version="1.0.0")
        self.boot("boot-00000002", firmware_version="1.1.0")
        self.assertEqual(Event.objects.filter(kind="FIRMWARE_CHANGED").count(), 1)

    def test_quality_and_voltage_must_agree(self):
        res = self.boot("boot-00000001", quality="estimated", voltage=None)
        self.assertEqual(res.status_code, 400)
        res = self.boot("boot-00000002", quality="no_reading", voltage=230.0)
        self.assertEqual(res.status_code, 400)

    def test_voltage_outside_plausible_range_rejected(self):
        self.assertEqual(self.boot("boot-00000001", voltage=999).status_code, 400)


class ReadNowTests(Base):
    def setUp(self):
        super().setUp()
        self.claim_for(self.alice)
        self.publish = mock.patch("devices.mqtt.publish_command").start()
        self.addCleanup(mock.patch.stopall)

    def read_now(self, user=None):
        return self.as_user(user or self.alice).post(f"/v1/devices/{DEVICE_ID}/read-now")

    @override_settings(READ_NOW_MIN_INTERVAL_SECONDS=0)
    def test_read_now_publishes_command_and_returns_request_id(self):
        res = self.read_now()
        self.assertEqual(res.status_code, 202)
        request_id = res.data["request_id"]
        self.publish.assert_called_once_with(DEVICE_ID, {"type": "read_now", "request_id": request_id})
        self.assertTrue(ReadRequest.objects.filter(request_id=request_id).exists())

    def test_other_user_cannot_request_a_reading(self):
        res = self.read_now(user=self.bob)
        self.assertEqual(res.status_code, 404)
        self.publish.assert_not_called()

    def test_rapid_repeat_is_refused(self):
        self.assertEqual(self.read_now().status_code, 202)
        res = self.read_now()
        self.assertEqual(res.status_code, 429)
        self.assertEqual(res.data["error"]["code"], "TOO_SOON")

    @override_settings(READ_NOW_MIN_INTERVAL_SECONDS=0)
    def test_broker_down_returns_503_and_leaves_no_request(self):
        self.publish.side_effect = mqtt.BrokerUnavailable("down")
        res = self.read_now()
        self.assertEqual(res.status_code, 503)
        self.assertEqual(ReadRequest.objects.count(), 0)

    @override_settings(READ_NOW_MIN_INTERVAL_SECONDS=0)
    def test_device_answer_completes_the_request(self):
        request_id = self.read_now().data["request_id"]
        res = self.as_device().post(
            "/v1/device/reading",
            {"request_id": request_id, "voltage": 229.8, "quality": "estimated"},
            format="json",
        )
        self.assertEqual(res.data["accepted"], True)
        self.device.refresh_from_db()
        self.assertEqual(self.device.last_voltage, 229.8)
        self.assertEqual(Reading.objects.get(request_id=request_id).source, "on_demand")

    @override_settings(READ_NOW_MIN_INTERVAL_SECONDS=0)
    def test_retried_answer_is_not_double_counted(self):
        request_id = self.read_now().data["request_id"]
        payload = {"request_id": request_id, "voltage": 229.8, "quality": "estimated"}
        self.as_device().post("/v1/device/reading", payload, format="json")
        res = self.as_device().post("/v1/device/reading", payload, format="json")
        self.assertEqual(res.data["accepted"], False)
        self.assertEqual(Reading.objects.filter(request_id=request_id).count(), 1)

    def test_unknown_request_id_is_rejected(self):
        res = self.as_device().post(
            "/v1/device/reading", {"request_id": "deadbeefdeadbeef", "voltage": 230, "quality": "estimated"},
            format="json")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.data["error"]["code"], "UNKNOWN_REQUEST")

    @override_settings(READ_NOW_MIN_INTERVAL_SECONDS=0)
    def test_one_device_cannot_answer_another_devices_request(self):
        request_id = self.read_now().data["request_id"]
        other_token = services.provision_device("PP-000002", "ABCD2345")
        res = self.as_device(token=other_token).post(
            "/v1/device/reading", {"request_id": request_id, "voltage": 230, "quality": "estimated"},
            format="json")
        self.assertEqual(res.status_code, 404)


class ReadingViewTests(Base):
    def test_device_view_marks_missing_reading_as_stale(self):
        self.claim_for(self.alice)
        data = self.as_user(self.alice).get(f"/v1/devices/{DEVICE_ID}").data["device"]
        self.assertTrue(data["is_stale"])
        self.assertIsNone(data["voltage"])

    @override_settings(READING_STALE_AFTER_SECONDS=600)
    def test_old_reading_is_stale_recent_is_not(self):
        self.claim_for(self.alice)
        Device.objects.filter(pk=self.device.pk).update(last_measured_at=timezone.now() - timedelta(minutes=5))
        self.assertFalse(self.as_user(self.alice).get(f"/v1/devices/{DEVICE_ID}").data["device"]["is_stale"])
        Device.objects.filter(pk=self.device.pk).update(last_measured_at=timezone.now() - timedelta(hours=2))
        self.assertTrue(self.as_user(self.alice).get(f"/v1/devices/{DEVICE_ID}").data["device"]["is_stale"])


class RetentionTests(Base):
    def test_prune_removes_old_readings_but_keeps_latest_on_device(self):
        old = timezone.now() - timedelta(days=60)
        Reading.objects.create(device=self.device, source="boot", measured_at=old, voltage=230, quality="estimated")
        Device.objects.filter(pk=self.device.pk).update(last_voltage=230, last_measured_at=old)
        call_command("prune_readings", stdout=open("/dev/null", "w"))
        self.assertEqual(Reading.objects.filter(device=self.device).count(), 0)
        self.device.refresh_from_db()
        self.assertEqual(self.device.last_voltage, 230)


class ProvisionTests(Base):
    def test_duplicate_provisioning_is_refused(self):
        from django.core.management.base import CommandError
        with self.assertRaises(CommandError):
            call_command("provision_device", DEVICE_ID, "ABCD2345", stdout=open("/dev/null", "w"))

    def test_bad_claim_code_alphabet_is_refused(self):
        from django.core.management.base import CommandError
        with self.assertRaises(CommandError):
            call_command("provision_device", "PP-000009", "PULSE0O1", stdout=open("/dev/null", "w"))


@override_settings(MQTT_BACKEND="aws_iot", AWS_IOT_ENDPOINT="example-ats.iot.us-east-1.amazonaws.com")
class AwsIotPublishTests(TestCase):
    def test_publishes_command_to_device_topic_through_iot_data_api(self):
        client = mock.Mock()
        with mock.patch("devices.mqtt._aws_iot_client", return_value=client):
            mqtt.publish_command("PP-000001", {"type": "read_now", "request_id": "abc"})
        client.publish.assert_called_once()
        kwargs = client.publish.call_args.kwargs
        self.assertEqual(kwargs["topic"], "powerpulse/PP-000001/command")
        self.assertEqual(kwargs["qos"], 1)
        self.assertIn('"request_id": "abc"', kwargs["payload"])

    def test_iot_failure_becomes_broker_unavailable(self):
        client = mock.Mock()
        client.publish.side_effect = RuntimeError("network down")
        with mock.patch("devices.mqtt._aws_iot_client", return_value=client):
            with self.assertRaises(mqtt.BrokerUnavailable):
                mqtt.publish_command("PP-000001", {"type": "read_now", "request_id": "abc"})

    @override_settings(AWS_IOT_ENDPOINT="")
    def test_missing_endpoint_is_refused_without_calling_aws(self):
        with mock.patch("devices.mqtt._aws_iot_client") as factory:
            with self.assertRaises(mqtt.BrokerUnavailable):
                mqtt.publish_command("PP-000001", {"type": "read_now", "request_id": "abc"})
            factory.assert_not_called()
