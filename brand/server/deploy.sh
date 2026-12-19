#!/usr/bin/env bash
# Wraps the finished build (src/brand/out) in images and starts Digital Construct Call Center.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
out=src/brand/out; v="$(cat "$out/VERSION")"
for t in migrator worker admin; do
  nice -n 19 podman build -q --target "$t" --build-arg SERVICE_VERSION="$v" -t "localhost/callcenter-$t:latest" -f Dockerfile "$out"
done
# The phone gateway: its shared secret with the worker, and the address phone companies reach this server on.
grep -qE '^SIP_GATEWAY_TOKEN=.+' .env || printf 'SIP_GATEWAY_TOKEN=%s\n' "$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)" >> .env
grep -qE '^SIP_PUBLIC_ADDRESS=.+' .env || printf 'SIP_PUBLIC_ADDRESS=%s\n' "$(ip -4 route get 1.1.1.1 | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')" >> .env
podman image exists docker.io/andrius/asterisk:22 || podman pull -q docker.io/andrius/asterisk:22
docker compose up -d --pull never --wait --wait-timeout 300
docker compose ps
