# Changelog

## Unreleased

### Changed
- **Backend rewritten in Django** (from TypeScript). Django REST framework, PostgreSQL in production, Docker for packaging.
- **Device model changed:** the device reads voltage once at boot and answers "read now" requests. There are no periodic heartbeats or telemetry, so there is no online/offline state.
- Commands reach the device over MQTT (Mosquitto broker), because the device sits behind a home router.
- Power policy: a power-on boot creates a restoration *candidate*, never a confirmed restoration.

### Added
- Django app `devices`: claim, ownership, device token auth, boot and reading endpoints, read-now, events, admin.
- Management commands: `provision_device`, `prune_readings`.
- Mosquitto configs with an ACL: devices read only their own command topic.
- Dockerfile and `docker-compose.yml` for local development (not yet built).
- Python device simulator at `tools/device_simulator.py`.
- 34 Django tests.

### Removed
- The TypeScript backend, shared contracts, device-protocol rules, and the TypeScript simulator. They are in git history at commit `865914b`.

### Not yet
- Firmware, mobile app, widgets, push notifications, deployment. See [docs/roadmap.md](docs/roadmap.md).
