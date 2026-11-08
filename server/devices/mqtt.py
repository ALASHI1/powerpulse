"""Publishes commands to devices through the MQTT broker.

The server only publishes. Devices hold their own outbound connection to the broker and
subscribe to their command topic, so no inbound connection to the home network is needed.
"""

from __future__ import annotations

import json
import logging
import ssl
import uuid

import paho.mqtt.client as mqtt_client
from django.conf import settings

logger = logging.getLogger("powerpulse")

PUBLISH_TIMEOUT_SECONDS = 5


class BrokerUnavailable(Exception):
    pass


def command_topic(device_id: str) -> str:
    return f"powerpulse/{device_id}/command"


_iot_client = None


def _aws_iot_client():
    """IoT Data API client. Credentials come from the standard AWS environment variables."""
    global _iot_client
    if _iot_client is None:
        import boto3

        _iot_client = boto3.client(
            "iot-data",
            endpoint_url=f"https://{settings.AWS_IOT_ENDPOINT}",
            region_name=settings.AWS_IOT_REGION,
        )
    return _iot_client


def publish_command(device_id: str, payload: dict) -> None:
    if settings.MQTT_BACKEND == "aws_iot":
        return _publish_aws_iot(device_id, payload)
    return _publish_mosquitto(device_id, payload)


def _publish_aws_iot(device_id: str, payload: dict) -> None:
    if not settings.AWS_IOT_ENDPOINT:
        raise BrokerUnavailable("AWS_IOT_ENDPOINT is not configured.")
    try:
        _aws_iot_client().publish(topic=command_topic(device_id), qos=1, payload=json.dumps(payload))
    except Exception as exc:  # botocore errors, network errors, missing credentials
        logger.warning("aws iot publish failed device=%s error=%s", device_id, exc)
        raise BrokerUnavailable(str(exc)) from exc


def _publish_mosquitto(device_id: str, payload: dict) -> None:
    if not settings.MQTT_HOST:
        raise BrokerUnavailable("MQTT_HOST is not configured.")

    client = mqtt_client.Client(
        callback_api_version=mqtt_client.CallbackAPIVersion.VERSION2,
        client_id=f"pp-server-{uuid.uuid4().hex[:12]}",
    )
    if settings.MQTT_USERNAME:
        client.username_pw_set(settings.MQTT_USERNAME, settings.MQTT_PASSWORD)
    if settings.MQTT_TLS:
        client.tls_set(cert_reqs=ssl.CERT_REQUIRED)

    try:
        client.connect(settings.MQTT_HOST, settings.MQTT_PORT, keepalive=30)
        client.loop_start()
        info = client.publish(command_topic(device_id), json.dumps(payload), qos=1)
        info.wait_for_publish(timeout=PUBLISH_TIMEOUT_SECONDS)
        if not info.is_published():
            raise BrokerUnavailable("Publish was not acknowledged.")
    except (OSError, ValueError, RuntimeError) as exc:
        logger.warning("mqtt publish failed device=%s error=%s", device_id, exc)
        raise BrokerUnavailable(str(exc)) from exc
    finally:
        client.loop_stop()
        client.disconnect()
