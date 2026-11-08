# PowerPulse architecture overview

Status legend used throughout: **Implemented** (code exists and is tested), **Simulated** (verified only against the simulator), **Hardware-verified** (physically tested; none yet), **Planned**.

## 1. System context

```
 [ PowerPulse device ]  --HTTPS-->  [ Device API ]  --> [ Firestore / repository ]
   ESP32-S3 + ADS1115                 (Cloud Functions)         |
        ^                                   |                    v
        | OTA (HTTPS, signed)               +--> [ Notifier: FCM/APNs ]
        |                                   ^
 [ Mobile app (Expo) + widgets ] ---------- +  (user API, Firebase Auth)
```

Current implementation covers the backend domain, the contracts, and the simulator. Firmware, the mobile app, and native widgets are **Planned**.

## 2. Repository layout (as built)

| Path | Purpose | Status |
|---|---|---|
| `packages/shared-types` | Zod schemas and TypeScript types for every message crossing a trust boundary | Implemented, tested |
| `packages/device-protocol` | Timing defaults, status derivation, restoration inference | Implemented, tested |
| `backend` | Framework-agnostic device service, router, in-memory repository, dev server | Implemented, tested |
| `tools/device-simulator` | Simulated device: scenarios, runner, CLI | Simulated, tested |
| `firmware/esp32-s3` | ESP-IDF project | Planned (Phase 4) |
| `apps/mobile` | Expo app and native widgets | Planned (Phase 2–3) |
| `hardware/` | Schematics, PCB, calibration data | Planned, blocked on component specs |

## 3. Key architecture decisions

### ADR-001: TypeScript monorepo with npm workspaces
- **Decision:** npm workspaces, TypeScript strict mode, one shared contracts package.
- **Why:** The device API, backend, simulator, and app share one data model. Zod gives runtime validation at the edge and inferred types inside.
- **Trade-off:** npm 10.9 crashes resolving peers for this tree, so `.npmrc` sets `legacy-peer-deps=true`. Revisit when the Expo workspace lands; Expo has its own peer-dependency demands.
- **Alternative considered:** pnpm. Better isolation, but it is not installed here and adds tooling the team must learn. Reasonable to switch later; the workspace layout would carry over.

### ADR-002: Business logic is transport-agnostic
- **Decision:** `DeviceService` and `handleRequest` know nothing about HTTP or Firebase. The transport authenticates the caller and passes in a `Principal`.
- **Why:** The same rules run in the Cloud Function, the dev server, and unit tests. Authentication failures are a transport concern; authorization (ownership, device-matches-path) stays in the service.
- **Trade-off:** One extra adapter layer per deployment target. Worth it: the Firebase wiring is the part most likely to change.

### ADR-003: Device ingestion through an authenticated API, not direct Firestore writes
- **Decision:** Devices call `POST /v1/devices/{id}/heartbeat` and `/telemetry`. They never hold Firestore credentials.
- **Why:** Direct client writes need per-device Firestore security rules tied to device identity. That is hard to make correct, is tied to one vendor's rules language, and gives the device write access to fields it should not own (for example, its own `powerState`). A dedicated API lets us validate payloads, rate-limit, reject duplicates, and derive state server-side.
- **Trade-off:** One more function to run and pay for. Acceptable for a product where the device is the untrusted party.
- **Comparison:**

| Option | Pros | Cons |
|---|---|---|
| Device writes to Firestore directly | Least code | Device needs cloud credentials or custom auth tokens; rules are hard to test; device can forge derived fields |
| **Authenticated ingestion API (chosen)** | Validation, idempotency, server-derived state, testable | Extra function; more latency than a direct write |
| MQTT broker (e.g. HiveMQ, AWS IoT Core) | Efficient for constant telemetry; built-in presence | New vendor and infra; per-device ACLs to manage; not needed at current rates |

### ADR-004: HTTPS for telemetry in V1; MQTT deferred
- **Decision:** HTTPS POST for heartbeats and telemetry.
- **Why:** At one heartbeat and one reading every 30 seconds per device, HTTPS overhead is small. HTTPS reuses the same TLS and certificate handling as OTA. Fewer moving parts for the first hardware run.
- **Trade-off:** Each request does a TLS handshake unless keep-alive is used, costing power and Wi-Fi airtime. Measure on hardware before deciding. If MQTT becomes necessary, the contracts in `shared-types` carry over unchanged.

### ADR-005: Power state is inferred, never assumed from silence
- **Decision:** `POWER_AVAILABLE` only while the device is recently seen. Silence gives `DEVICE_OFFLINE` (connectivity lost, power unknown) or `UNKNOWN` (never seen). Restoration after silence is a **candidate**, not a confirmed event. Full policy: [power-detection.md](power-detection.md).
- **Why:** The device has no backup battery and cannot send a shutdown message. A Wi-Fi drop looks identical to a power cut from the backend's side.

### ADR-006: Claim codes are scrypt-hashed, single-use, and expiring
- **Decision:** Pairing uses an 8-character claim code, stored as an scrypt hash salted with the device id. Wrong or unknown device ids return the same `CLAIM_INVALID`.
- **Why:** About 40 bits of entropy would be brute-forceable against a fast hash if the database leaked. scrypt makes each guess expensive.
- **Open:** A server-side pepper from Secret Manager and per-device attempt limiting are still TODO. `DEVICE_ALREADY_CLAIMED` reveals that a device exists and is owned; accepted for V1, to be revisited.

### ADR-007: Idempotent ingestion keyed on device-persisted sequence numbers
- **Decision:** Each heartbeat and telemetry message carries a `sequence` that the firmware must persist in NVS so it survives reboots. Duplicates are ignored. Heartbeats at or below the last accepted sequence are rejected as duplicates.
- **Why:** Retries and offline buffering will re-deliver messages. A per-boot counter would reset on reboot and wrongly drop valid data, so the counter must survive reboot.
- **Dependency:** The firmware must honour this. Recorded in the protocol docs as a firmware requirement.

## 4. Open decisions (blocking hardware work, not software)

These are listed in [../hardware/open-questions.md](../hardware/open-questions.md). Summary:

1. Exact ESP32-S3 board, flash size (≥ 8 MB required, 16 MB preferred), and pinout confirmation.
2. Transformer, fuse, bridge rectifier, and regulator ratings. **Not invented here.**
3. Voltage divider values and ADC protection. Calibration method and data.
4. Device credential mechanism (see below).

## 5. Open decisions (software)

| Topic | Current position | Needed before |
|---|---|---|
| Device authentication | Not implemented. Dev server uses insecure headers. Candidate: per-device signing key provisioned at factory, backend verifies a signed request. | Phase 4 (firmware) |
| BLE provisioning | Recommended approach (BLE for Wi-Fi credentials). Not evaluated against an ESP-IDF BLE stack yet. | Phase 4 |
| OTA hosting | Firebase Storage behind signed URLs, plus signature verification in firmware. | Phase 4 |
| Notifier | `RecordingNotifier` only. FCM/APNs through Expo Notifications later. | Phase 2 |
| Firebase runtime | Node 22 targeted (`engines >= 22`). Node 24 appears to be preview for 2nd-gen functions per current release notes. | Phase 1 deployment |

## 6. Version research (checked this session)

Checked with web search only; **verify against official stable pages before pinning**.

- **ESP-IDF:** Stable line appears to be v5.5.x (docs show v5.5.2 with ESP32-S3 pages). A v6.0 beta is listed but is not stable. Recommendation: pin to the latest 5.5.x patch unless the stable docs show a newer release. Sources: [ESP-IDF v5.5.2 ESP32-S3 docs](https://documentation.espressif.com/esp-idf/en/v5.5.2/esp32s3/index.html), [ESP-IDF releases](https://www.github.com/espressif/esp-idf/releases?page=4).
- **Expo:** SDK 58.0.0 with React Native 0.88 is listed, but I could not confirm it is a stable (non-beta) release. Decision deferred to Phase 2; check the Expo SDK versions page then. Source: [Expo SDK 58 reference](https://docs.expo.dev/versions/v58.0.0).
- **Firebase Cloud Functions (2nd gen):** Node 22 is supported. Node 24 and 26 appear as preview in release notes. Source: [Cloud Run functions release notes](https://docs.cloud.google.com/functions/docs/release-notes).

## 7. Security baseline (current)

- No secrets in the repository. `.gitignore` excludes `.env*`, service-account files, and Firebase config files. `backend/.env.example` holds only non-secret settings.
- The dev server refuses to start without `PP_DEV_AUTH=1` and refuses under `NODE_ENV=production`.
- Error responses never include internal messages (covered by a test).
- Telemetry is validated strictly (unknown fields rejected; plausible voltage bounds; quality/voltage consistency).
- Device identity from the transport is checked against the payload device id on every device route.
