# Test plan and results

Every result is labelled by what was actually run.

## Run the server tests

Against Postgres (the local compose database, host port 5433):

```bash
docker compose up -d db
cd server && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
DJANGO_DEBUG=1 DATABASE_URL=postgres://powerpulse:local-only-password@127.0.0.1:5433/powerpulse \
  python manage.py test devices
```

Port 5433 is used because a local Postgres on this machine already holds 5432.

## Results

### Automated (Django test runner)

| Suite | Tests | Ran on | Result |
|---|---|---|---|
| Claim rules | 7 | Postgres 16 (compose), SQLite | Pass |
| Ownership and listing | 3 | Postgres 16, SQLite | Pass |
| Device authentication | 4 | Postgres 16, SQLite | Pass |
| Boot reports | 7 | Postgres 16, SQLite | Pass |
| Read-now and answers | 10 | Postgres 16, SQLite. Broker **mocked** | Pass |
| Staleness | 2 | Postgres 16, SQLite | Pass |
| Retention | 1 | Postgres 16, SQLite | Pass |
| Provisioning | 2 | Postgres 16, SQLite | Pass |
| **Total** | **34** | | **All pass on both databases** |

### Build and run (Docker, this machine)

| Check | Result |
|---|---|
| `docker compose build web` (Python 3.12 image, collectstatic) | Built |
| Postgres and broker containers start | Pass |
| Web container starts, runs migrations, answers HTTP | Pass (401 for an anonymous request, as designed) |

### Broker and end-to-end (real Mosquitto 2.1.2 with Dynamic Security)

| Check | Expected | Result |
|---|---|---|
| Device login, own command topic | Granted | Pass |
| Device login, another device's topic | Denied | Pass |
| Device login, wrong password | Refused | Pass |
| Device publishes to its own command topic | Dropped, no subscriber receives it | Pass |
| Server login publishes to a device | Accepted | Pass |
| Server login subscribes | Denied | Pass |
| read-now round trip: server publishes → device receives over MQTT → answers over HTTPS → device view updates | Pass (`[SIMULATED]` device, real broker, real server in Docker) |

### AWS IoT Core (live, account 436599343044, region us-east-1)

Run against the real AWS endpoint with real device certificates. Device `PP-000001` and a second test device `PP-000002`.

| Check | Expected | Result |
|---|---|---|
| Device connects with its own certificate and client ID | Connected | Pass |
| Device subscribes to its own command topic | Granted | Pass |
| Server (publish-only key) publishes to a device's command topic | Delivered to that device | Pass |
| Device receives the command on its own topic (read-now, end to end) | Received | Pass |
| Device subscribes to another device's topic | No acknowledgement; nothing delivered | Pass (see note) |
| Device 2 receives its own traffic while device 1 is blocked | Device 2 receives | Pass |
| Device publishes into another device's topic | Not delivered | Pass |
| Device certificate connects under another device's client ID | Refused | Pass |
| Server key publishes outside `powerpulse/*` | Forbidden | Pass |
| Server key publishes to `powerpulse/PP-000001/command` | Accepted | Pass |
| Django: AWS publish path, unit tests (mocked boto3) | Pass | 3 tests added, 37 in total pass |

Note on the cross-device subscribe check: the first run reported a false FAIL, because it counted an acknowledgement from the device's own, allowed subscription. In the re-runs, the device got no acknowledgement for the other device's topic and received nothing from it. In some runs the connection dropped, and in others it stayed open. Both are denials. We have not confirmed exactly how AWS handles each case, so treat this row as "denied, nothing delivered", not "disconnected".

Not yet tested: the Django server publishing to live AWS from its own process (done only through the test client above), the device firmware, TLS from a real ESP32, and the 12-month free-tier usage limits.

### Earlier manual check (before the broker change)

Sign-in, claim with the printed code (201), boot report with `power_on` (202, creates a restoration candidate), read-now without a broker (503 `BROKER_UNAVAILABLE`, no request left behind), device view and events.

## Not yet run

| Item | Why | What it needs |
|---|---|---|
| TLS on the broker (port 8883) | Local broker is plain MQTT on localhost | A domain name and certificate on the VM |
| Production VM, Cloud Run, Supabase | Not created | GCP billing that is open for the project; Supabase password |
| Firmware, app, widgets, hardware | Not started | Phases 2–5 |

## Required tests still to write

- Production settings: the server refuses to start without `DJANGO_SECRET_KEY`; secure cookie flags.
- Broker: re-run the ACL checks above after any change to the setup scripts.
- Firmware unit tests (ADC conversion, reset-reason mapping, read-now handling). Phase 4.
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
