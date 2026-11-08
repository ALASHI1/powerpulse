# PowerPulse

**Know when public power returns.** A Wi-Fi device plugged into public-power (NEPA) outlets reports whether mains is present and an estimated voltage. Users can ask for a fresh reading from the app at any time.

> **Status: server built and tested. Nothing is deployed, and no firmware, app, or hardware exists yet.** Nothing here has been run on physical hardware.

## What exists

| Part | Location | Status |
|---|---|---|
| Django API (claim, boot, read-now, events) | `server/` | Built, 34 tests pass |
| Mosquitto broker config and ACL | `mqtt/` | Written, not yet run |
| Docker image and local compose stack | `server/Dockerfile`, `docker-compose.yml` | Written, not yet built |
| Device simulator (Python) | `tools/device_simulator.py` | Built, not yet run over MQTT |
| Firmware, mobile app, widgets | — | Not started |

## Quick start (server)

Requires Python 3.12 or 3.11.

```bash
cd server
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
DJANGO_DEBUG=1 python manage.py migrate
DJANGO_DEBUG=1 python manage.py test devices        # runs the 34 tests
DJANGO_DEBUG=1 python manage.py runserver
```

Create a login for the app with `python manage.py createsuperuser`, then provision a device:

```bash
python manage.py provision_device PP-000001 PULSE234   # prints the device token once
```

Environment variables are listed in [server/.env.example](server/.env.example). `DJANGO_SECRET_KEY` is required unless `DJANGO_DEBUG=1`.

## Docs

- [Architecture and decisions](docs/architecture/overview.md)
- [Power detection and restoration policy](docs/architecture/power-detection.md)
- [API v1](docs/api/v1.md)
- [Test plan and results](docs/testing/test-plan.md)
- [Known limitations](docs/known-limitations.md)
- [Hardware open questions](docs/hardware/open-questions.md)
- [Roadmap](docs/roadmap.md)
- [Broker setup](mqtt/README.md)
- [Guidance for contributors and AI agents](AGENTS.md)
- [Changelog](CHANGELOG.md)

## Safety

PowerPulse connects to mains. All 230 V wiring stays inside a certified, enclosed, isolated adapter, and custom circuitry works only on the low-voltage side. No hardware ratings in this repository are final. See [docs/hardware/open-questions.md](docs/hardware/open-questions.md).
