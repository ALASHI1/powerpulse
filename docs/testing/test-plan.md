# Test plan and results

Every result here is labelled by what was actually run.

## Run the tests

```bash
cd server
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
DJANGO_DEBUG=1 python manage.py test devices
```

## Results (this milestone)

| Suite | Tests | Result | Level |
|---|---|---|---|
| Claim rules (correct, wrong, unknown, owned, expired, hashed, recorded) | 7 | Pass | Django test client, real SQLite |
| Ownership and listing | 3 | Pass | Django test client |
| Device authentication (missing, wrong, user-as-device, hash-only storage) | 4 | Pass | Django test client |
| Boot reports (stored, idempotent, restoration candidate, crash reset, firmware change, validation) | 7 | Pass | Django test client |
| Read-now and answers (publish, ownership, rate limit, broker down, answer, retry, unknown id, cross-device) | 10 | Pass | Django test client, broker **mocked** |
| Staleness | 2 | Pass | Django test client |
| Retention (old readings pruned, latest kept) | 1 | Pass | Django test client |
| Provisioning (duplicate, bad code alphabet) | 2 | Pass | Management command |
| **Total** | **34** | **All pass** | |

Manual check, against a local `runserver` with SQLite (not Postgres, not Docker):

- Sign-in returns a token.
- Claim with the printed code returns 201.
- Device boot with `power_on` returns 202, sets the latest voltage, and creates a restoration candidate event.
- Read-now returns 503 `BROKER_UNAVAILABLE`, because no broker is configured, and leaves no request behind.
- Device view and event list return the expected data.

## Not yet run

| Item | Why not | What it needs |
|---|---|---|
| Docker image build | Docker daemon not running | Start OrbStack, then `docker compose build` |
| Postgres test run | Tests use SQLite | Run the tests against the compose Postgres |
| Real Mosquitto broker: ACL, password file, TLS | Homebrew install failed on this machine; no Docker | Docker, or a working Homebrew |
| Device simulator end to end over MQTT | Needs a broker | As above |
| Deployed Cloud Run and Supabase | Not created | GCP billing account (see below) |
| Firmware, app, widgets, hardware | Not started | Phases 2–5 |

## Suggested end-to-end run, once Docker is up

```bash
docker compose up -d db mqtt
# Add logins to the broker. Do NOT use -c here: it would wipe the existing file.
docker compose exec mqtt mosquitto_passwd -b /mosquitto/config/passwd pp-server local-only-server-password
docker compose exec mqtt mosquitto_passwd -b /mosquitto/config/passwd PP-000001 "<device token>"
docker compose restart mqtt   # the broker reads the password file at startup
cd server && DJANGO_DEBUG=1 MQTT_HOST=127.0.0.1 MQTT_PORT=1883 MQTT_TLS=0 MQTT_PASSWORD=local-only-server-password python manage.py runserver
# In another terminal: provision a device (its token is printed), claim it, then run the simulator with the same token.
python tools/device_simulator.py --device PP-000001 --token "<device token>" --mqtt-port 1883 --no-tls --server http://127.0.0.1:8000
```

The device token is printed by `provision_device`. Use the same value for the device login on the broker and for the simulator.

Expected: the simulator reports its boot, the app's read-now request reaches the device over MQTT, and the simulator posts an answer that updates the device view.

## Required tests still to write

- Firmware unit tests (ADC conversion, filtering, calibration, reset reason mapping). Phase 4.
- Broker ACL tests: a device can read only its own topic, and cannot write to others.
- Settings tests for production startup refusal and secure cookie flags.
- Notification delivery and deduplication, once FCM/APNs is connected.

## Hardware validation (Phase 5)

Each item needs dated physical evidence, firmware version, and calibration version:
1. Pinout verified against the exact board.
2. Regulator output at idle and during Wi-Fi transmit peaks.
3. ADS1115 communicates over I²C.
4. Divider and protection survive a short on the divider input without exceeding ADC limits.
5. Captured ADC data and calibration fit.
6. Boot reading and reset reason are correct after a real power cut and restore.
7. Read-now round trip over a real home router and the real broker.
8. OTA update success, interrupted download, and forced validation failure with rollback.
