# MQTT broker

Mosquitto relays "read now" commands from the server to devices. Devices keep one outbound
connection open and subscribe to `powerpulse/<device_id>/command`. The server only publishes.

## Adding a device login

The MQTT username is the device id and the password is its device token (the value printed by
`provision_device`). Add it with:

```bash
mosquitto_passwd -b /path/to/passwd PP-000001 '<device token>'
```

Reload the broker after changing the file. In Docker, run the command inside the container
(`docker compose exec mqtt mosquitto_passwd -b /mosquitto/config/passwd PP-000001 '<token>'`).

## Server login

`pp-server` is the server's own login. Add it the same way, using `MQTT_PASSWORD` from the server's
environment.

## TLS (production)

Put the certificate chain and key in `/mosquitto/certs/` (`fullchain.pem`, `privkey.pem`). A
Let's Encrypt certificate needs a domain name pointing at the VM. Certificates expire, so renewal
must be scheduled.
