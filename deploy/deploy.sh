#!/bin/sh
# Copies the server source to the EC2 instance, builds the image there, and restarts the stack.
# Building on the server means this works without Docker running on your laptop.
#
# Usage:
#   SERVER=ubuntu@18.214.24.154 KEY=~/.powerpulse/aws-iot/ec2-powerpulse-server.pem sh deploy/deploy.sh
#
# Prerequisite (once): create /opt/powerpulse/.env on the server from deploy/env.example, and fill
# in the secrets there. This script never writes secrets.
set -eu
: "${SERVER:?set SERVER, for example ubuntu@<elastic-ip>}"
: "${KEY:?set KEY to the SSH private key path}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SSH="ssh -i $KEY -o StrictHostKeyChecking=accept-new $SERVER"

echo "Preparing server directories..."
$SSH 'sudo mkdir -p /opt/powerpulse/src && sudo chown -R $(id -u):$(id -g) /opt/powerpulse'

echo "Copying server source (no virtualenv, no local database files)..."
tar -C "$HERE/../server" \
  --exclude .venv --exclude __pycache__ --exclude db.sqlite3 --exclude staticfiles \
  -czf - . | $SSH 'tar -C /opt/powerpulse/src -xzf -'

echo "Copying compose and Caddy files..."
scp -i "$KEY" -q "$HERE/docker-compose.prod.yml" "$SERVER:/opt/powerpulse/docker-compose.yml"
scp -i "$KEY" -q "$HERE/Caddyfile" "$SERVER:/opt/powerpulse/Caddyfile"

echo "Building image on the server and starting the stack..."
$SSH 'set -e
  cd /opt/powerpulse
  test -f .env || { echo "Missing /opt/powerpulse/.env. Create it from deploy/env.example first."; exit 1; }
  sudo docker build -q -t powerpulse-web:latest src >/dev/null
  sudo docker compose up -d
  sudo docker compose ps'
