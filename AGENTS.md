# Guidance for contributors and AI agents

Read this before changing code. It records the project's working rules.

## Non-negotiable rules

1. **Status labels are honest.** Every claim is one of: *implemented*, *simulated*, *hardware-verified*, or *planned*. Never describe a feature as working on hardware unless physical test evidence exists. Simulated results are labelled as simulated everywhere, including logs and docs.
2. **Simulator data is not evidence.** Results from `tools/device-simulator` prove backend logic only. They say nothing about the ADC, the voltage divider, or real Wi-Fi behaviour.
3. **Voltages are estimates.** Do not describe a reading as true RMS, lab-grade, or accurate until calibration data supports it. The field is `estimatedMainsVoltage` for a reason.
4. **Do not invent hardware values.** Fuse ratings, regulator specs, transformer ratings, divider values, and protection values stay open until confirmed from datasheets. Put them in `docs/hardware/open-questions.md`, not in code.
5. **No mains wiring in custom circuitry.** Designs stay on the isolated low-voltage side. Never connect 9 V AC to ESP32 or ADS1115 pins.
6. **No secrets in git.** Use environment variables and `*.example` templates. `.env*`, service-account files, and Firebase app config files are gitignored; keep it that way. Never add a Firebase admin key or shared production secret to firmware or the mobile app.
7. **Do not reintroduce** a battery, cellular module, or second mains adapter without explicit approval.
8. **Silence is not an outage.** Never map a missing heartbeat to `POWER_AVAILABLE` or to a confirmed power loss. Restoration after a gap is a candidate. See `docs/architecture/power-detection.md`.

## Engineering conventions

- **TypeScript strict mode** everywhere. Config extends `tsconfig.base.json`.
- **Contracts first.** Any message crossing a trust boundary gets a Zod schema in `packages/shared-types`, and the backend validates against it. Schemas are strict: unknown fields are rejected.
- **Identity comes from the transport, never the body.** Routes check the principal type, and device routes check the principal matches the path device. Keep both checks.
- **Errors are structured.** Throw `ApiError` with a known code. Never return internal messages to clients.
- **Injectable time and I/O.** Use `Clock`, `DeviceRepository`, and `Notifier` interfaces so tests stay deterministic.
- **Idempotency.** Telemetry and heartbeats are idempotent on `(deviceId, sequence)`. Keep it that way in any new storage implementation.
- **Thresholds live in one place.** Timing defaults are in `packages/device-protocol/src/config.ts`. Do not scatter literals.
- **Keep dependencies minimal.** Add a dependency only with a clear reason.

## Workflow

```bash
npm test             # build + all tests; must pass before you report success
npm run typecheck    # must pass
```

- Run the tests before claiming a change works. Report the actual results, including failures.
- When a requirement changes, update the relevant docs in the same change: architecture, API, test plan, roadmap, and changelog.
- Do not commit unless asked.
- Commit messages and PR descriptions use the attribution lines the user supplies in the session.

## Where things are

| Need | Look at |
|---|---|
| Message shapes | `packages/shared-types/src` |
| Timing defaults and status rules | `packages/device-protocol/src` |
| Business rules | `backend/src/device-service.ts` |
| Routes and validation | `backend/src/router.ts` |
| Simulated devices | `tools/device-simulator/src/scenario.ts` |
| Power policy | `docs/architecture/power-detection.md` |
| Open hardware questions | `docs/hardware/open-questions.md` |
