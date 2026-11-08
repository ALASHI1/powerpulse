#!/bin/sh
# Adds one device's broker login. The password is the device token printed by `provision_device`.
#
#   DEVICE_ID=PP-000001 DEVICE_TOKEN='...' sh add-device.sh
#
# The token is read from the environment so it doesn't end up in shell history.
set -eu

: "${DEVICE_ID:?set DEVICE_ID, for example PP-000001}"
: "${DEVICE_TOKEN:?set DEVICE_TOKEN to the token printed by provision_device}"
: "${MQTT_ADMIN_PASSWORD:?set MQTT_ADMIN_PASSWORD}"

case "$DEVICE_ID" in
  PP-[0-9][0-9][0-9][0-9][0-9][0-9]) ;;
  *) echo "DEVICE_ID must look like PP-000001" >&2; exit 1 ;;
esac

HOST="${MQTT_CTRL_HOST:-127.0.0.1}"
PORT="${MQTT_CTRL_PORT:-1883}"

ctrl() {
  mosquitto_ctrl -h "$HOST" -p "$PORT" -u admin -P "$MQTT_ADMIN_PASSWORD" dynsec "$@"
}

ctrl createClient "$DEVICE_ID" -p "$DEVICE_TOKEN"
ctrl addClientRole "$DEVICE_ID" device
echo "Added broker login for $DEVICE_ID."
