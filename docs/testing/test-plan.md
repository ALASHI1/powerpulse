# Test plan

Every result below is labelled by what was actually run. Nothing here is hardware-verified.

## How to run

```bash
npm install
npm test            # builds shared packages in order, then runs every workspace's tests
npm run typecheck   # strict typecheck of all source and test files
```

Manual end-to-end (dev server, insecure header auth, simulated device):

```bash
PP_DEV_AUTH=1 PORT=8787 npm run dev -w @powerpulse/backend      # terminal 1
npm run sim -w @powerpulse/device-simulator -- --url http://127.0.0.1:8787 --scenario power-cut-restore --speed 1
```

Use `--speed 1` for offline and restoration checks. Higher speeds compress the gaps, so the 90 s real-clock offline threshold will not trigger.

## Results as of this milestone

| Suite | Tests | Result | Level |
|---|---|---|---|
| `packages/shared-types` contracts | 13 | Pass | Unit |
| `packages/device-protocol` status and events | 11 | Pass | Unit |
| `backend` device service | 18 | Pass | Unit, in-memory repository |
| `backend` router (auth, validation, errors) | 10 | Pass | Unit |
| `tools/device-simulator` end-to-end scenarios | 5 | Pass | Simulated integration (in-process, controlled clock) |
| Dev server over HTTP, manual run | 2 flows | Pass | Simulated integration (real HTTP, separate process) |
| Strict typecheck, source and tests | all | Pass | Static |

Total automated: 57 tests, all passing.

The HTTP manual run replayed 40 simulated messages with 40 accepted, then exercised a wrong claim code (`CLAIM_INVALID`), a correct claim (201), a second user's claim (`DEVICE_ALREADY_CLAIMED`), owner reads (`POWER_AVAILABLE`, `ONLINE`), and a non-owner read (404).

## Coverage by area

| Area | Automated (simulated) | Hardware-verified |
|---|---|---|
| Claim codes: wrong, expired, reused, owned | Yes | No (no device yet) |
| Device identity matches path and body | Yes | No |
| Telemetry validation and plausible bounds | Yes | No |
| Duplicate telemetry and heartbeat | Yes | No |
| Older buffered reading does not overwrite newer | Yes | No |
| Offline state after heartbeats stop | Yes (simulated) | No |
| Restoration candidate, single notification | Yes (simulated) | No |
| Wi-Fi drop produces the same candidate | Yes (simulated) | No |
| Stale reading flagging | Yes | No |
| ADC conversion, filtering, voltage estimation | **Not started** (Phase 4) | No |
| Wi-Fi reconnection and backoff | **Not started** (Phase 4) | No |
| OTA: install, interruption, rollback | **Not started** (Phase 4) | No |
| Mobile dashboard, widgets, notifications | **Not started** (Phases 2–3) | No |

## Required tests not yet written

- Firmware unit tests (ADC conversion, filter, calibration, OTA version comparison, rollback decision). Phase 4, against mocked ADC input.
- Mobile tests (dashboard states, pairing, preferences). Phase 2.
- Notification delivery and deduplication through a real FCM/APNs path. Phase 2.
- Firestore security rules tests, using the emulator. Phase 1, once the Firestore repository exists.
- Load and rate-limit tests at the transport layer.

## Hardware validation (Phase 5), not yet possible

Each item needs physical evidence recorded with date, firmware version, and calibration version:
1. Pinout verified against the exact board.
2. Regulator output at idle and at Wi-Fi transmit peaks.
3. ADS1115 communicates over I²C.
4. Divider and protection survive a fault (for example, a short on the divider input) without exceeding ADC limits.
5. Captured ADC data and calibration fit.
6. Wi-Fi reconnect after a real access point restart.
7. Real power cut and restoration, with the backend's state and notifications recorded.
8. OTA update success, interrupted download, and forced failed validation with rollback.
