# PowerPulse architecture

Status labels: **Implemented** (written and tested), **Simulated** (verified only with the simulator), **Hardware-verified** (physically tested; none yet), **Planned**.

## System

```
 ESP32-S3 (home, behind router)          Cloud
 ┌───────────────────────────┐           ┌─────────────────────────────────────┐
 │ reads voltage once at boot│──HTTPS──▶ │ Django API (Cloud Run)              │
 │ answers "read now"        │◀─HTTPS──  │   └─ Postgres (Supabase)            │
 │                           │           │                                     │
 │ subscribes to its command │◀──MQTT──  │ MQTT broker (GCP VM, Mosquitto)     │
 │ topic (outbound TLS)      │           │   ▲ publishes "read now"            │
 └───────────────────────────┘           └───┴─────────────────────────────────┘
                                                ▲
                                  App (Expo, planned) ── "read now" button
```

The device only makes outbound connections. Nothing on the home network is exposed.

## Components

| Component | Where | Status |
|---|---|---|
| Django API, business rules, admin | `server/` | Implemented, tested |
| Device token auth, error shape, validation | `server/devices/` | Implemented, tested |
| Command publisher | `server/devices/mqtt.py` | Implemented, tested end to end against a local broker |
| Mosquitto broker config and access control | `mqtt/` | Running locally with Dynamic Security. TLS not yet run |
| Docker image and compose stack | `server/Dockerfile`, `docker-compose.yml` | Built and running locally |
| Device simulator (Python) | `tools/device_simulator.py` | Implemented, runs against HTTP and MQTT |
| Firmware (ESP-IDF) | — | Planned |
| Mobile app (Expo) and widgets | — | Planned |

## Decisions

### ADR-001: Django, Postgres, Docker
- **Decision:** Django and Django REST framework, with Postgres and Docker. The server is a single image.
- **Why:** Django's admin, auth, and migrations cover most of what we need. Keeping one language on the server and one image keeps the system minimal.
- **Trade-off:** The earlier TypeScript backend was removed (it is in git history at commit `865914b`). Its rules were ported; its tests were re-written.

### ADR-002: Device reads once at boot, plus on-demand reads
- **Decision:** No periodic readings and no heartbeats. The device reads once at boot and answers user requests.
- **Why:** Fewer requests and simpler device firmware. The boot itself is a useful signal, because a device restarts when mains returns.
- **Trade-off:** The server cannot tell whether the device is online. See [power-detection.md](power-detection.md).

### ADR-003 (updated): Production broker is AWS IoT Core
- **Decision:** AWS IoT Core is the production broker. Each device has its own X.509 certificate. Access is scoped per device with thing-name policy variables. The server publishes with a separate key that can only publish to `powerpulse/*`.
- **Why:** The free options we checked either were retired (HiveMQ Serverless), had unclear access control (EMQX Serverless), or needed a server we would have to secure ourselves. AWS gives per-device identity without shared secrets, and its free tier covers about 50 devices online 24/7 for 12 months.
- **Trade-off:** After the free period, connection minutes are billed. The rate needs checking before scale-up. The $5 monthly budget alert is set up to catch surprises.
- **Still Mosquitto:** the local development stack keeps Mosquitto, so development doesn't depend on AWS.

### ADR-003 (original): Commands go through an MQTT broker, not HTTP
- **Decision:** The device keeps one outbound MQTT connection. The server publishes "read now" to the device's topic.
- **Why:** The device sits behind a home router and cannot be reached over HTTP. An outbound connection works without port forwarding, and the device gets commands instantly.
- **Trade-off:** One more service to run (Mosquitto on a VM). If the broker is down, the button fails but readings still arrive at boot.

### ADR-004: Hosting
| Part | Choice | Why |
|---|---|---|
| API | Cloud Run (GCP) | Scales to zero; deploys the Docker image directly |
| Database | Supabase Postgres | Free Postgres that doesn't expire the way Render's does |
| Broker | Mosquitto on a GCP e2-micro VM | The always-free VM tier; a single broker is enough for ~100 devices |

Free tiers can change. The request and storage limits in these choices need re-checking before launch.

### ADR-005: Device credentials
- Each device has a random 256-bit secret, shown once at provisioning. The server stores only its SHA-256 hash.
- The same token is the device's MQTT password. The MQTT username is the device id. The broker's Dynamic Security plugin (default deny) lets that device receive only its own command topic. See [mqtt/README.md](../../mqtt/README.md).
- The claim code is stored as a Django password hash (salted, slow), so a leaked database doesn't reveal it.

This is a shared secret per device. It is simpler than per-device signing keys and fits the current scale. Replacing it with signed requests or device certificates is a possible later step if the threat model changes.

### ADR-006: Idempotency
- Boot reports carry a random `boot_id`. Repeats are ignored.
- Reading answers are matched to a pending `read-now` request and can be answered once.
- Events have deterministic ids with a unique constraint.

### ADR-007: Server-side timestamps
- The ESP32 has no reliable clock until it syncs time. Readings are stamped by the server when they arrive, so device clocks are never trusted.

## Open decisions

| Topic | Position | Needed before |
|---|---|---|
| Notification delivery (FCM/APNs) | Not connected. Events are logged. | Mobile phase |
| Account signup and password reset | Admin-created accounts for now | Pilot with real users |
| Firmware OTA | Not designed | Firmware phase |
| TLS certificate for the broker | Needs a domain name pointing at the VM | Production broker |
| Free-tier limits | To re-check before launch | Launch |

## Security baseline

- No secrets in the repository. `.gitignore` excludes `.env*`, the MQTT password file, and the local virtualenv.
- Production refuses to start without `DJANGO_SECRET_KEY`.
- Production sets secure cookies and HTTPS redirects.
- Error responses never include internal messages.
- Devices can only read their own command topic on the broker, and only answer their own requests.
- Other users' devices return 404, so their existence isn't revealed.
