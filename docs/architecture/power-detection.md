# Power state and restoration detection policy

Status: **Implemented** (backend and shared logic, unit and simulated integration tests). **Hardware-verified: no.**

## Why this document exists

PowerPulse has no backup battery. When public electricity fails, the device stops, and it cannot tell the cloud. So the backend has to infer power from the messages it does receive. This policy defines what each state means and where the inference is uncertain.

## States

| Field | Values | Meaning |
|---|---|---|
| `powerState` | `POWER_AVAILABLE` | The device reported recently. Public power is available at the device. |
| | `DEVICE_OFFLINE` | No recent contact. **Power state unknown.** Does not mean an outage. |
| | `UNKNOWN` | Device has never connected. |
| `connectivityState` | `ONLINE`, `OFFLINE`, `NEVER_SEEN` | Whether the backend has heard from the device. Independent of power. |
| `measurementQuality` | `estimated`, `out_of_range`, `saturated`, `invalid`, `no_reading` | Trust in the last voltage reading. |
| `isStale` | boolean | The last reading is older than `staleReadingSeconds`. |

A silent device is never reported as `POWER_AVAILABLE`, and it is never reported as a confirmed outage.

## Thresholds (provisional defaults, `DEFAULT_TIMING` in `packages/device-protocol`)

| Setting | Default | Notes |
|---|---|---|
| Heartbeat interval | 30 s | Device side |
| Telemetry interval | 30 s | Device side |
| Offline threshold | 90 s | About three missed heartbeats |
| Stale reading threshold | 300 s | Provisional |

These are starting values from the product spec. They must be validated on hardware, including how often the ESP32 really wakes and sends.

## Restoration policy

A **restoration candidate** is emitted when a device returns after a silent gap longer than the offline threshold.

- Event kind: `POWER_RESTORATION_CANDIDATE`. The name is deliberately not "restored".
- Detail text states that Wi-Fi or internet loss cannot be excluded.
- Emitted once per return. Later heartbeats from the same online session produce no further notification.
- First-ever contact emits `DEVICE_ONLINE` only, never a restoration candidate.
- An ordinary heartbeat from an online device emits nothing.

### Why a reconnect is not proof of restoration

From the backend, these look the same:

1. Public power failed, then came back. The device rebooted and reconnected.
2. The router or Wi-Fi dropped, power never failed. The device reconnected.
3. The internet dropped for a few minutes.

The **simulated** `wifi-drop` scenario demonstrates case 2 producing the same candidate as case 1.

### How uncertainty is handled

- The app displays "Public power probably back" and the gap length, never "Power restored" as fact.
- Notifications use the candidate wording from the spec: "NEPA Is Back!" wording is acceptable only if the notification body states it is an estimate. **Open product decision:** confirm exact wording with the product owner.
- Duplicate suppression: each candidate has a deterministic `eventId` (`deviceId:kind:timestamp`). The notifier ignores repeats.
- Optional future signal: if the firmware records a reboot reason or uptime, a reboot with a short uptime strengthens the power-cut hypothesis. A Wi-Fi drop with a long uptime is more likely connectivity. **Not implemented**, needs hardware data first.

## Known gaps

- **No offline timer yet.** `DEVICE_OFFLINE` is derived when the app or backend reads the device, but no scheduled job emits a `DEVICE_OFFLINE` event or sends an offline notification. Planned for Phase 1 completion (scheduled sweep).
- **No power-measurement cross-check yet.** The voltage reading is not used to confirm restoration; a reading in range after the gap would strengthen the candidate, but hardware calibration is needed first.
- **Clock source.** The backend uses its own clock as the authority. The device's `sentAt` and `measuredAt` are informational and only bounded for skew (5 minutes into the future is rejected).

## Tests covering this policy

- `packages/device-protocol/tests/status.test.ts`: state derivation, threshold edges, clock-skew clamp.
- `packages/device-protocol/tests/events.test.ts`: transition rules.
- `backend/tests/device-service.test.ts`: one candidate per return, duplicate suppression, firmware-change events.
- `tools/device-simulator/tests/scenarios.test.ts`: power-cut and Wi-Fi-drop scenarios end to end, with silence checked as `DEVICE_OFFLINE`.
