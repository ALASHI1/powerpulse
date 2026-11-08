# Power detection and restoration policy

Status: **Implemented** in the Django server, with unit tests. **Hardware-verified: no.**

## What the device does

- It reads the voltage **once per boot** and sends it to the server.
- It answers a **read-now** request when a user asks for a fresh reading.
- It sends nothing else. No heartbeats, no periodic readings.

The device is always plugged into public power, so it is always able to run. But the server has no way to know the device is powered unless the device contacts it.

## What the server can know

| Question | Answer | Why |
|---|---|---|
| Did the device start up? | Yes, with a time and reset reason | Boot reports |
| Did public power come back? | **Probably**, when the reset reason is `power_on` | A device powers up after mains returns |
| Is the device powered right now? | **Unknown** | Silence is not evidence of an outage |
| Is the reading recent? | Yes or no, against `PP_READING_STALE_AFTER_SECONDS` | Timestamp of the last reading |

The app must not show "Power is ON" or "Power is OFF" as a live fact. It shows the last reading, when it was taken, and whether that is stale.

## Restoration candidate

A boot with reset reason `power_on` creates a `POWER_RESTORATION_CANDIDATE` event, with this detail text:

> The device powered up. Public power is probably available, but this is not confirmed.

Why it's a candidate and not a confirmed restoration:

- A power-on reset happens when the mains returns. It also happens after someone unplugs and replugs the device, or after a power dip that the device survived.
- Watchdog and software resets are crashes, not power events, so they do not create a candidate. A brownout reset is recorded but does not create a candidate.

Duplicate protection: each event's id is `device:kind:boot_id`, and events are stored with that id as a unique key. A repeated boot upload never creates a second event.

## What we are not doing yet

- **No "device went quiet" alert.** Without check-ins the server cannot tell "off" from "no network". This was a deliberate choice.
- **No live power check.** The read-now button asks the device for a fresh voltage, but a failed or slow answer doesn't mean there is no power.
- **No notification delivery.** Events are recorded and logged. Push notifications (FCM/APNs) are not connected.

## Open questions

- Should a brownout reset (reason `brownout`) produce its own event? It may matter for a home with unstable mains.
- Notification wording. Proposed title: "Public power may be back". Body: "Home Power restarted and is reachable again. Estimated voltage: 231 V." Needs product sign-off.
- The stale threshold (600 s) is a placeholder until hardware data shows how often real readings are needed.

## Tests

- `server/devices/tests.py`: `BootTests` (restoration candidate, crash resets don't create one, duplicate boots ignored), `ReadNowTests`, `ReadingViewTests` (staleness).
