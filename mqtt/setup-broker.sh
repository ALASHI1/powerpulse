#!/bin/sh
# One-time broker setup: default-deny access, the "device" role, and the server login.
# Run where mosquitto_ctrl can reach the broker (inside the broker container, or on the VM).
#
#   MQTT_ADMIN_PASSWORD=... MQTT_SERVER_PASSWORD=... sh setup-broker.sh
#
# Secrets come from the environment, never from this file.
set -eu

: "${MQTT_ADMIN_PASSWORD:?set MQTT_ADMIN_PASSWORD (the admin login created by dynsec init)}"
: "${MQTT_SERVER_PASSWORD:?set MQTT_SERVER_PASSWORD (login the Django server uses to publish)}"

HOST="${MQTT_CTRL_HOST:-127.0.0.1}"
PORT="${MQTT_CTRL_PORT:-1883}"

ctrl() {
  mosquitto_ctrl -h "$HOST" -p "$PORT" -u admin -P "$MQTT_ADMIN_PASSWORD" dynsec "$@"
}

# 1. Deny everything by default. Only the roles below grant access.
for acl in publishClientSend publishClientReceive subscribe unsubscribe; do
  ctrl setDefaultACLAccess "$acl" deny
done

# 2. Device role: receive its own command topic, and subscribe to nothing else.
#    %u is replaced by the device's username (its device id).
ctrl createRole device
ctrl addRoleACL device publishClientReceive 'powerpulse/%u/command' allow
ctrl addRoleACL device subscribePattern 'powerpulse/%u/command' allow
ctrl addRoleACL device subscribeLiteral 'powerpulse/%u/command' allow

# 3. Server role: publish commands to any device, nothing else.
ctrl createRole server
ctrl addRoleACL server publishClientSend 'powerpulse/#' allow

# 4. The server's own login.
ctrl createClient pp-server -p "$MQTT_SERVER_PASSWORD"
ctrl addClientRole pp-server server

echo "Broker set up: default deny, device and server roles created."
