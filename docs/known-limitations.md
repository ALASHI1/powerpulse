# Known limitations

## Security

- **Device credentials are shared secrets**, one per device, stored as a hash on the server. A leaked device token lets someone impersonate that device until it's reprovisioned. There is no rotation endpoint yet.
- **The claim code is short.** It's protected by a slow hash and a single-use, expiring window, but there is no per-device attempt limit yet.
- **`DEVICE_ALREADY_CLAIMED` reveals that a device exists and is owned.** Accepted for now.
- **Each device is added to the broker by hand** (`mqtt/add-device.sh`). This is fine for a pilot but should be automated before scaling.
- **The broker admin login is a single shared secret.** It lives in `mqtt/.env.local` locally and on the VM. Rotate it if it leaks.
- **No rate limit on sign-in** (`/v1/auth/token`). Add before public launch.
- **Admin-created accounts only.** There is no signup or password reset.

## Functional

- **No "device went quiet" alert.** This follows from the design: without check-ins, silence is not evidence of anything.
- **Restoration is a candidate.** A power-on boot is strong evidence, but someone unplugging and replugging the device looks the same.
- **Read-now can fail for two reasons we can't distinguish:** the device is off, or its network is down. The app will show "no answer", not "no power".
- **No notification delivery.** Events are logged only.
- **Notification preferences** are not modelled.
- **One device per user is the tested path.** The data model supports more.

## Measurement

- **No firmware exists yet.** Every voltage in this repository is simulated, and the simulator's values are random.
- **No calibration.** The 0–400 V bounds are plausibility limits, not accuracy claims.
- **Estimated voltage only.** The ADC sees a scaled, rectified DC bus, so readings are estimates, not true RMS.

## Infrastructure

- **Nothing deployed.** The Docker image has not been built, the broker has not been run, and Cloud Run and Supabase are not set up.
- **GCP billing is closed** on the account that owns the `powerpulsetech` project. The VM cannot be created until a billing account is active.
- **The broker is a single point of failure** for the read-now button. Readings still reach the server at boot.
- **Free tiers can change.** Limits in the hosting choices need re-checking before launch.
- **Postgres is untested.** Tests use SQLite. Production uses Postgres, and differences in behaviour (for example, row locking) have not been exercised.
- **Time is the server's clock.** Readings are stamped when they arrive, so network delay is included in the timestamp.

## Hardware

- **Nothing is hardware-verified.** See [testing/test-plan.md](testing/test-plan.md).
- **No hardware ratings are chosen.** See [hardware/open-questions.md](hardware/open-questions.md).
