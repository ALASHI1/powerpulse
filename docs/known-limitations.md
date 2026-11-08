# Known limitations

Current state of the repository. Each item is either on the roadmap or an open decision.

## Security

- **Dev-only authentication.** The local dev server trusts `X-PP-Dev-User` and `X-PP-Dev-Device` headers. It is refused without `PP_DEV_AUTH=1` and under `NODE_ENV=production`, but it must never be exposed beyond localhost.
- **No device credentials yet.** Devices cannot yet prove their identity. Device routes accept whatever principal the transport supplies.
- **Claim-code brute force is only partly mitigated.** scrypt slows each guess, but there is no per-device attempt limit and no pepper yet.
- **`DEVICE_ALREADY_CLAIMED` leaks ownership.** Accepted for V1; revisit if it becomes a privacy concern.
- **No rate limiting** at any layer.
- **In-memory storage only.** Data is lost on restart.

## Functional

- **Offline is derived, not emitted.** `DEVICE_OFFLINE` is computed when a device is read. No scheduled job yet emits offline events or notifications.
- **Restoration is a candidate.** There is no independent evidence of power restoration in V1. This is the documented design, not a bug.
- **No notification delivery.** `RecordingNotifier` only; nothing reaches a phone.
- **No configuration or OTA endpoints.**
- **Notification preferences are not modelled.** Every event goes to the notifier.
- **Multi-device per user is supported by the data model**, but the API and UI have not been exercised with more than one device for one user beyond the tests.
- **Timestamps.** The backend trusts its own clock. No NTP or time-sync behaviour is defined for the device.

## Measurement

- **No firmware exists.** Every voltage in this repository is simulated. Simulated values are random within a band and say nothing about the physical circuit.
- **No calibration.** The 0–400 V bounds are only plausibility limits, not accuracy claims.
- **Estimated voltage only.** The ADC sees a scaled rectified DC bus, so readings are estimates, not true RMS.

## Tooling

- **npm peer-dependency workaround.** `.npmrc` sets `legacy-peer-deps=true` because npm 10.9 crashes resolving peers for this workspace. This will affect the Expo workspace too; re-evaluate then.
- **Build order matters.** Packages consume each other's built `dist/`. Use the root `npm run build`, which lists workspaces in dependency order. I have not tested `npm run build --workspaces` on its own, so avoid relying on it.
- **Tests are not in the build output.** Test files are typechecked by the root `tsconfig.tests.json`, not by each package's own `tsconfig`.
- **Git.** The repository has no version control history yet.

## Hardware

- **Nothing is hardware-verified.** See [testing/test-plan.md](testing/test-plan.md) for the list.
- **No hardware ratings are chosen.** Fuse, regulator, transformer, and divider values are open. See [hardware/open-questions.md](hardware/open-questions.md).
