# Changelog

## 0.1.0 — Foundation (unreleased)

### Added
- Monorepo with npm workspaces: `packages/shared-types`, `packages/device-protocol`, `backend`, `tools/device-simulator`.
- Zod data contracts for telemetry, heartbeats, claim requests, device views, and events.
- Device status derivation that keeps power state, connectivity, and measurement quality separate.
- Power-restoration inference that emits a candidate, never a confirmed restoration. See [docs/architecture/power-detection.md](docs/architecture/power-detection.md).
- Transport-agnostic device service and router covering claim, heartbeat, telemetry, device views, and events.
- Scrypt-hashed, single-use, expiring claim codes.
- Idempotent ingestion keyed on device sequence numbers.
- Local dev server (insecure header auth, guarded).
- Device simulator with named scenarios: `nominal`, `power-cut-restore`, `wifi-drop`.
- 57 automated tests, plus strict typechecking of source and tests.
- Architecture, API, testing, hardware, and roadmap documentation.

### Not included
- Firmware, mobile application, native widgets, Firebase deployment, device authentication, OTA. See [docs/roadmap.md](docs/roadmap.md).
