# Guidance for contributors and AI agents

Read this before changing code.

## Rules

1. **Status labels are honest.** Describe each feature as *implemented*, *simulated*, *hardware-verified*, or *planned*. Never say something works on hardware without physical test evidence. Say what was actually run, and say what was not.
2. **Simulator data is not evidence.** `tools/device_simulator.py` proves server behaviour only. It says nothing about the ADC, the voltage divider, or real Wi-Fi.
3. **Voltages are estimates.** Never call a reading true RMS, lab-grade, or accurate until calibration data supports it.
4. **Do not invent hardware values.** Fuse, regulator, transformer, divider, and protection values stay open until confirmed from datasheets. They belong in `docs/hardware/open-questions.md`.
5. **No mains wiring in custom circuitry.** Designs stay on the isolated low-voltage side.
6. **No secrets in git.** Use environment variables and `*.example` files. `.env*`, the MQTT password file, and service-account files are gitignored. Keep it that way.
7. **Do not reintroduce** a battery, cellular module, or second mains adapter without explicit approval.
8. **Silence is not an outage.** Never infer power state from a device being quiet. A power-on boot is a *candidate* restoration, never a confirmed one.
9. **Do not add periodic check-ins** without asking first. The design is boot-time readings plus on-demand reads, chosen to keep traffic and cost low.

## Conventions

- **Identity comes from the credential, never the body.** Device routes take the device from its token, not from a path or body field. User routes return 404 for other users' devices.
- **One error shape.** Raise `ServiceError` for business rules. Everything else goes through `devices/errors.py`. Never return internal messages.
- **Validate at the edge.** Serializers check every field. Quality and voltage must agree.
- **Idempotent writes.** Boot reports are keyed by `boot_id`. Read answers are matched to a pending request. Events use unique ids.
- **Server stamps time.** Do not trust device timestamps; the ESP32 has no reliable clock at boot.
- **Keep dependencies minimal.** Add one only with a clear reason, and pin it in `server/requirements.txt`.

## Workflow

```bash
cd server
DJANGO_DEBUG=1 python manage.py test devices
```

- Run the tests before reporting success. Report the real result, including failures.
- When a requirement changes, update the docs in the same change: architecture, API, test plan, roadmap, and changelog.
- Do not commit or push unless asked.

## Where things are

| Need | Look at |
|---|---|
| Models | `server/devices/models.py` |
| Business rules | `server/devices/services.py` |
| Routes and permissions | `server/devices/views.py`, `urls.py`, `auth.py` |
| Validation | `server/devices/serializers.py` |
| Error shape | `server/devices/errors.py` |
| Command publishing | `server/devices/mqtt.py` |
| Broker config | `mqtt/` |
| Simulated device | `tools/device_simulator.py` |
| Policy | `docs/architecture/power-detection.md` |
