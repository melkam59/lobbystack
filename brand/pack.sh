#!/usr/bin/env bash
# Collects a finished build into brand/out. Needs no rebuild, so it can be run again on its own.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
out=$PWD/brand/out; rm -rf "$out"; mkdir -p "$out"
export SERVICE_VERSION="${SERVICE_VERSION:-callcenter-$(date +%Y%m%d%H%M)}"
for p in contracts db domain jobs providers shared telemetry; do
  if [ -d "packages/$p/dist/$p/src" ]; then cp -R "packages/$p/dist/$p/src/." "packages/$p/dist/"; fi
done
pnpm deploy --filter @callcenter/worker --prod --legacy "$out/worker"
pnpm deploy --filter @callcenter/db --prod --legacy "$out/migrator"
cp -a apps/admin/.next/standalone "$out/admin"
mkdir -p "$out/admin/apps/admin/.next"
cp -a apps/admin/.next/static "$out/admin/apps/admin/.next/static"
helpers=$(find "$PWD/node_modules/.pnpm" -type d -path '*/node_modules/@swc/helpers' -print -quit)
mkdir -p "$out/admin/${helpers#"$PWD"/}" && cp -R "$helpers/." "$out/admin/${helpers#"$PWD"/}/"
# The marketing site is off, so its pictures stay out.
mkdir -p "$out/admin/apps/admin/public"
tar -C apps/admin/public --exclude=./illustrations --exclude=./screenshots -cf - . | tar -C "$out/admin/apps/admin/public" -xf -
find "$out" -type f \( -name '*.map' -o -name '*.nft.json' \) -delete
cp brand/one-origin.cjs brand/live-socket.cjs "$out/admin/"
echo "$SERVICE_VERSION" > "$out/VERSION"; du -sh "$out"/*
