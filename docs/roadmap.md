# Roadmap

| Phase | Deliverable | Status |
|---|---|---|
| 0. Architecture | Architecture, decisions, version research | **Done** (rewritten for the Django design) |
| 1. Server | Django API, device auth, boot and read-now, tests | **Done in code.** Not yet run in Docker, on Postgres, or deployed |
| 1b. Hosting | Docker image, compose stack, broker, Cloud Run, Supabase | **Local stack running and verified.** Cloud deployment blocked on GCP billing |
| 2. App | Expo app: sign-in, dashboard, read-now button, claim flow | **Not started** |
| 3. Widgets | Native Android and iOS widgets | **Not started** |
| 4. Firmware | ESP-IDF: ADC, boot report, MQTT subscribe, read-now answer, OTA design | **Not started** |
| 5. Hardware | Physically verified prototype | **Blocked** on component specs |
| 6. Production | PCB, enclosure, test procedures, regulatory | **Not started** |

## Next steps, in order

1. ~~Start Docker, build the image, run the tests on Postgres~~ Done locally. See [testing/test-plan.md](testing/test-plan.md).
2. ~~Run the broker and the end-to-end check~~ Done locally, including access-control checks.
3. **Enable billing** on the `powerpulsetech` GCP project (still closed for the active login), then create the e2-micro VM in us-central1 with Mosquitto and TLS.
4. **Deploy** the server to Cloud Run with Supabase Postgres, and point the broker's `pp-server` login at it.
5. **Decide** the open product questions: notification wording, whether brownout resets alert, and the stale threshold.
6. **Phase 2:** the app, starting with sign-in and the read-now button.
7. **Phase 4:** firmware, starting with the boot report and the MQTT subscriber, which can be tested without the power circuit.

## Decisions still open

- Device credential scheme, after the first hardware tests (see [architecture/overview.md](architecture/overview.md), ADR-005).
- Notification delivery: FCM and APNs through Expo.
- Firmware OTA hosting and signing.
- Whether to add a second broker for redundancy.
