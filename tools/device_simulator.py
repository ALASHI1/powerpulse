"""SIMULATED PowerPulse device. Stands in for the ESP32 to exercise the server end to end.

Behaviour matches the firmware contract:
  1. On start (boot): read the voltage once and POST it to /v1/device/boot.
  2. Stay connected to the MQTT broker and subscribe to powerpulse/<device_id>/command.
  3. On a read_now command: take a reading and POST it to /v1/device/reading.

Every value is random and labelled [SIMULATED]. Nothing here says anything about the
physical voltage circuit or the real firmware.

  Local Mosquitto (development):
  python tools/device_simulator.py --device PP-000001 --token "<device token>" \
      --server http://127.0.0.1:8000 --mqtt-host 127.0.0.1 --mqtt-port 1883 --no-tls

  AWS IoT Core (certificate login, the production path):
  python tools/device_simulator.py --device PP-000001 --token "<device token>" \
      --server https://powerpulse-api.alashi.tech --aws-iot-cert <dir>/PP-000001.cert.pem \
      --aws-iot-key <dir>/PP-000001.private.key --aws-iot-ca <dir>/AmazonRootCA1.pem \
      --mqtt-host a15n2ds0us8fps-ats.iot.us-east-1.amazonaws.com --mqtt-port 8883
"""

from __future__ import annotations

import argparse
import json
import random
import secrets
import ssl
import sys
import time
import urllib.error
import urllib.request

import paho.mqtt.client as mqtt_client

SIM = "[SIMULATED]"


def simulated_voltage() -> tuple[float, str]:
    voltage = round(random.uniform(222.0, 238.0), 1)
    return voltage, "estimated"


def post(server: str, path: str, token: str, body: dict) -> dict:
    request = urllib.request.Request(
        server.rstrip("/") + path,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Device {token}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"{path} failed: HTTP {error.code} {error.read().decode(errors='replace')}") from error


def report_boot(args: argparse.Namespace) -> None:
    voltage, quality = simulated_voltage()
    result = post(args.server, "/v1/device/boot", args.token, {
        "boot_id": secrets.token_hex(16),
        "firmware_version": args.firmware,
        "reset_reason": args.reset,
        "voltage": voltage,
        "quality": quality,
    })
    print(f"{SIM} boot reported: reset={args.reset} voltage={voltage} V accepted={result.get('accepted')}", flush=True)


def make_on_message(args: argparse.Namespace):
    def on_message(client, userdata, message):
        try:
            command = json.loads(message.payload)
        except json.JSONDecodeError:
            print(f"{SIM} ignored a malformed command", flush=True)
            return
        if command.get("type") != "read_now":
            print(f"{SIM} ignored unknown command type {command.get('type')!r}", flush=True)
            return
        voltage, quality = simulated_voltage()
        result = post(args.server, "/v1/device/reading", args.token, {
            "request_id": command["request_id"],
            "voltage": voltage,
            "quality": quality,
        })
        print(f"{SIM} answered read_now {command['request_id'][:8]}: {voltage} V accepted={result.get('accepted')}",
              flush=True)

    return on_message


def run(args: argparse.Namespace) -> int:
    report_boot(args)

    if args.aws_iot_cert:
        # AWS IoT Core: the client ID must equal the thing name, and the certificate is the login.
        client = mqtt_client.Client(
            callback_api_version=mqtt_client.CallbackAPIVersion.VERSION2,
            client_id=args.device,
        )
        client.tls_set(ca_certs=args.aws_iot_ca, certfile=args.aws_iot_cert, keyfile=args.aws_iot_key,
                       tls_version=ssl.PROTOCOL_TLSv1_2)
    else:
        client = mqtt_client.Client(
            callback_api_version=mqtt_client.CallbackAPIVersion.VERSION2,
            client_id=f"sim-{args.device}-{secrets.token_hex(3)}",
        )
        client.username_pw_set(args.device, args.token)
        if args.tls:
            client.tls_set(cert_reqs=ssl.CERT_REQUIRED)
    client.on_message = make_on_message(args)
    client.on_connect = lambda c, u, f, rc, p: c.subscribe(f"powerpulse/{args.device}/command", qos=1)
    client.connect(args.mqtt_host, args.mqtt_port, keepalive=30)
    client.loop_start()
    print(f"{SIM} subscribed, waiting for read_now commands (Ctrl-C to stop)", flush=True)

    try:
        deadline = time.monotonic() + args.seconds if args.seconds else None
        while deadline is None or time.monotonic() < deadline:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        client.loop_stop()
        client.disconnect()
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="SIMULATED PowerPulse device.")
    parser.add_argument("--device", required=True)
    parser.add_argument("--token", required=True, help="Device token printed by provision_device.")
    parser.add_argument("--server", default="http://127.0.0.1:8000")
    parser.add_argument("--mqtt-host", default="127.0.0.1")
    parser.add_argument("--mqtt-port", type=int, default=8883)  # AWS IoT and production use 8883
    parser.add_argument("--no-tls", dest="tls", action="store_false", help="Local development broker only.")
    parser.add_argument("--firmware", default="1.0.0")
    parser.add_argument("--reset", default="power_on", choices=["power_on", "software", "watchdog", "brownout", "other"])
    parser.add_argument("--seconds", type=int, default=0, help="Stop after N seconds (0 = run until Ctrl-C).")
    parser.add_argument("--aws-iot-cert", help="Device certificate PEM (AWS IoT Core mode).")
    parser.add_argument("--aws-iot-key", help="Device private key PEM (AWS IoT Core mode).")
    parser.add_argument("--aws-iot-ca", help="Amazon Root CA 1 PEM (AWS IoT Core mode).")
    args = parser.parse_args(argv)
    return run(args)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
