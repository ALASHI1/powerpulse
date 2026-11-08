# PowerPulse

**Know when public power returns.** A Wi-Fi electricity monitor for homes that run on public power (NEPA) with generator or inverter backup. A device plugged into a public-power outlet reports whether mains is present and an estimated voltage, to a cloud backend, to a mobile app and home-screen widgets.

> **Status: foundation only.** The backend domain, shared contracts, and device simulator are built and tested. There is no firmware, mobile app, or hardware yet. Nothing in this repository has been tested on physical hardware.

## What exists today

| Component | Location | Status |
|---|---|---|
| Data contracts (Zod) | `packages/shared-types` | Implemented, tested |
| Status and restoration rules | `packages/device-protocol` | Implemented, tested |
| Backend service and API router | `backend` | Implemented, tested (in-memory storage) |
| Local dev server | `backend/src/dev-server.ts` | Implemented, insecure, dev only |
| Device simulator | `tools/device-simulator` | Implemented, simulated data only |
| Firmware (ESP-IDF) | — | Not started |
| Mobile app (Expo) and widgets | — | Not started |
| Firebase deployment | — | Not started |

## Quick start

Requires Node.js 22 or later.

```bash
npm install            # uses .npmrc (legacy-peer-deps, see docs/known-limitations.md)
npm test               # builds shared packages, runs all 57 automated tests
npm run typecheck      # strict typecheck of source and tests
```

Run the API locally with the simulated device, in two terminals:

```bash
npm run dev:backend
npm run sim -w @powerpulse/device-simulator -- --scenario power-cut-restore --speed 1
```

The dev server listens on `http://127.0.0.1:8787`, seeds simulated device `PP-000001` with claim code `PULSE234`, and accepts insecure header auth (`X-PP-Dev-User`, `X-PP-Dev-Device`). It refuses to start without `PP_DEV_AUTH=1` and under `NODE_ENV=production`.

## Documentation

- [Architecture overview and decisions](docs/architecture/overview.md)
- [Power-state and restoration policy](docs/architecture/power-detection.md)
- [Device and user API v1](docs/api/v1.md)
- [Test plan and results](docs/testing/test-plan.md)
- [Hardware open questions](docs/hardware/open-questions.md)
- [Roadmap](docs/roadmap.md)
- [Known limitations](docs/known-limitations.md)
- [Changelog](CHANGELOG.md)
- [Guidance for contributors and AI agents](AGENTS.md)

## Safety

PowerPulse is connected to mains. All 230 V wiring must stay inside a certified, enclosed, isolated adapter. The custom circuitry works only on the low-voltage side. No hardware ratings in this repository are final, and no electrical design should be built from them until the component specifications are confirmed. See [docs/hardware/open-questions.md](docs/hardware/open-questions.md).
