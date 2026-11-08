# Implementation roadmap

Phases follow the master development brief. Status reflects what is in the repository now.

| Phase | Deliverable | Status |
|---|---|---|
| 0. Discovery and architecture | Architecture doc, roadmap, repo structure, version research | **Done** (overview, ADRs, research notes; version pins still to confirm) |
| 1. Backend foundation | Backend accepting simulated telemetry | **Partly done**: domain, contracts, router, dev server, tests. Remaining: Firebase Functions wrapper, Firestore repository, Firebase Auth, security rules, scheduled offline sweep, notifier |
| 2. React Native app | Android and iOS dev builds with simulated data | **Not started** |
| 3. Widgets | Native Android and iOS home-screen widgets | **Not started** |
| 4. Firmware | ESP-IDF firmware compiling, with mocked ADC and logic tests | **Not started** |
| 5. Hardware integration | Physically verified prototype | **Blocked** on component specs (see [hardware/open-questions.md](hardware/open-questions.md)) |
| 6. Production preparation | PCB, enclosure, test procedures, regulatory | **Not started**, after Phase 5 |

## Next steps, in order

1. **Phase 1 completion:** wrap the service in a Firebase Functions HTTP handler; implement a Firestore `DeviceRepository` with deterministic telemetry document ids; add the scheduled offline sweep that emits `DEVICE_OFFLINE`; write Firestore security rules with emulator tests.
2. **Confirm versions:** ESP-IDF (latest stable 5.5.x patch unless docs show otherwise), Expo SDK (confirm stable release), Firebase Functions Node runtime. Record the pins in the architecture doc.
3. **Phase 4 start (firmware):** ESP-IDF project skeleton, partition table with two OTA slots, NVS-persisted sequence counter, ADC conversion and estimation module with mocked input and tests. Starts before hardware arrives, because its logic is testable without a board.
4. **Phase 2 start (app):** after the Expo SDK is confirmed and the workspace peer-dependency issue is resolved.

## Decisions still open

- Device authentication scheme (ADR-003 and [architecture/overview.md](architecture/overview.md) section 5).
- BLE provisioning library and flow.
- OTA hosting and signing key management.
- Exact notification wording for restoration candidates.
