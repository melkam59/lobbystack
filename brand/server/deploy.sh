#!/usr/bin/env bash
# Wraps the finished build (src/brand/out) in images and starts Digital Construct Call Center.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
out=src/brand/out; v="$(cat "$out/VERSION")"
for t in migrator worker admin; do
  nice -n 19 podman build -q --target "$t" --build-arg SERVICE_VERSION="$v" -t "localhost/callcenter-$t:latest" -f Dockerfile "$out"
done
docker compose up -d --pull never --wait --wait-timeout 300
docker compose ps
