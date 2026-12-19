#!/usr/bin/env bash
# Builds the three images' contents into brand/out, as the Dockerfiles do, without Docker.
# The server then only has to copy them into a plain Node image.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
set -a; . brand/links.env; set +a
export NEXT_TELEMETRY_DISABLED=1 BRAND_APP_NAME="Digital Construct Call Center" DEPLOYMENT_MODE=self_hosted_standard MARKETING_SITE=false STORAGE_PROVIDER=local
export SERVICE_VERSION="${SERVICE_VERSION:-callcenter-$(date +%Y%m%d%H%M)}"
pnpm --filter @callcenter/embed build && node scripts/copy-widget-embed.mjs
if [ "${LOW_MEMORY_BUILD:-}" = true ]; then
  # Packages once, one at a time; the worker and the admin without their type checks.
  for p in contracts shared telemetry db providers jobs domain agent-core web-voice; do
    [ -d "packages/$p/dist" ] || pnpm --filter "@callcenter/$p" run --if-present build
  done
  (cd apps/worker && NODE_OPTIONS=--max-old-space-size=1300 pnpm exec tsup --config tsup.config.ts)
  (cd apps/admin && NODE_ENV=production NODE_OPTIONS=--max-old-space-size=1200 pnpm exec next build && pnpm run marketing:postbuild)
else
  pnpm --filter "@callcenter/worker..." build
  pnpm --filter "@callcenter/admin..." build
fi
bash brand/pack.sh
