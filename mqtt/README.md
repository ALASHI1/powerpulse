# MQTT broker

## Production: AWS IoT Core (account `436599343044`, region `us-east-1`)

This is the production broker. It replaces the Mosquitto VM plan, because the free
Mosquitto options were either retired (HiveMQ) or unclear on access control (EMQX).

- **Endpoint:** `a15n2ds0us8fps-ats.iot.us-east-1.amazonaws.com`, port 8883 (TLS, Amazon Root CA 1).
- **Device identity:** one IoT "thing" per device (`PP-000001`, ...) with its own X.509 certificate.
  The certificate is the MQTT login. The client ID must equal the thing name.
- **Device policy (`PowerPulseDevicePolicy`):** the device may connect as its own thing, subscribe
  and receive only on `powerpulse/<its own thing name>/command`. Thing-name policy variables
  enforce this.
- **Server identity (`powerpulse-server`):** an IAM user that may only `iot:Publish` to
  `powerpulse/*`. The server publishes through the IoT Data API (`MQTT_BACKEND=aws_iot`).
- **Secrets:** certificates, private keys, and the server key live in `~/.powerpulse/aws-iot/`
  (mode 600, outside the repo). Never copy them into the repo or into chat.

Verified live on AWS (see the test plan): the device receives its own command; the server's
command reaches the device; a device cannot receive another device's traffic; a certificate cannot
connect under another device's client ID; the server key cannot publish outside `powerpulse/*`.

Adding a device: `aws iot create-thing`, `aws iot create-keys-and-certificate`, attach the policy,
and `aws iot attach-thing-principal`, as done for PP-000001 and PP-000002. The device gets its
certificate and key during manufacturing. Automating this is a known gap (see
docs/known-limitations.md).

## Local development: Mosquitto

Mosquitto relays "read now" commands from the server to devices. Each device keeps one outbound
connection open and subscribes to `powerpulse/<device_id>/command`. The server only publishes. Nothing on
the home network needs to accept inbound connections.

Access control uses Mosquitto's **Dynamic Security plugin**, which denies everything by default. The
plain ACL file can't do this: Mosquitto allows any topic that no rule matches.

## Roles

| Role | Can do |
|---|---|
| `device` | Receive messages on its own `powerpulse/<device_id>/command` topic. Nothing else. |
| `server` (login `pp-server`) | Publish to `powerpulse/#`. Cannot subscribe. |
| `admin` | Manage the broker through `$CONTROL/dynamic-security/#`. Used only by the setup scripts. |

Devices cannot publish, and they cannot read another device's topic. Both were tested against the running broker.

## Files

| File | Purpose | Commit it? |
|---|---|---|
| `mosquitto.dev.conf` | Local broker config (port 1883, localhost only) | Yes |
| `mosquitto.conf` | Production config (TLS on 8883) | Yes |
| `setup-broker.sh` | One-time setup: default-deny, roles, server login | Yes |
| `add-device.sh` | Adds one device's login | Yes |
| `.env.local` | Admin and server passwords for the broker | **No** (gitignored) |
| `dynamic-security.json` | Broker access database, with password hashes | **No** (lives in the `mqttdata` volume) |

## Local setup (Docker)

```bash
# 1. Generate secrets once (kept out of git)
umask 077
printf "MQTT_ADMIN_PASSWORD=%s\nMQTT_SERVER_PASSWORD=%s\n" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > mqtt/.env.local
set -a; . mqtt/.env.local; set +a
printf "MQTT_SERVER_PASSWORD=%s\n" "$MQTT_SERVER_PASSWORD" > .env   # used by docker-compose.yml

# 2. Create the broker's access database (offline, once)
docker compose run --rm --no-deps -T --entrypoint mosquitto_ctrl mqtt \
  dynsec init /mosquitto/data/dynamic-security.json admin "$MQTT_ADMIN_PASSWORD"

# 3. Start the broker and apply the roles
docker compose up -d mqtt
docker compose exec -T -e MQTT_ADMIN_PASSWORD -e MQTT_SERVER_PASSWORD mqtt sh -s < mqtt/setup-broker.sh

# 4. Add each device, using the token printed by provision_device
DEVICE_ID=PP-000001 DEVICE_TOKEN='<token>' \
  docker compose exec -T -e DEVICE_ID -e DEVICE_TOKEN -e MQTT_ADMIN_PASSWORD mqtt sh -s < mqtt/add-device.sh
```

Step 2 must run only once. Running `dynsec init` again fails because the file already exists, which is what we want.

## Production (GCP VM)

Run the same scripts on the VM, with `MQTT_CTRL_HOST` and `MQTT_CTRL_PORT` pointing at the broker, or
run them inside the container. Use the production config (`mosquitto.conf`) with a real certificate.

TLS needs a domain name pointing at the VM. Put the certificate chain and key in `/mosquitto/certs/`
(`fullchain.pem`, `privkey.pem`). Let's Encrypt certificates expire, so renewal must be scheduled.
Do not expose the admin control port to the internet. Keep the admin commands on the VM itself.

## Verified behaviour (local Docker, Mosquitto 2.1.2)

- A device login reads its own command topic.
- A device login reading another device's topic is denied.
- A device publishing to its own command topic is dropped and never reaches subscribers.
- A wrong password is refused at connect.
- The server publishes to devices and cannot subscribe.
- read-now end to end: server publishes, device receives over MQTT, device answers over HTTPS.

Not yet verified: TLS on port 8883, and the production VM.
