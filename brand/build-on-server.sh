#!/usr/bin/env bash
# Builds on the server in a throwaway container: lowest priority and a hard memory cap,
# so a build that needs too much is killed instead of the other apps.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
NODE=docker.io/library/node:26.14.0-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c
podman rm -f callcenter-build >/dev/null 2>&1 || true
nice -n 19 ionice -c 3 podman run -d --name callcenter-build --memory 1700m --memory-swap 3900m --oom-score-adj 900 \
  -v "$PWD:/app:z" -w /app -e CI=1 -e LOW_MEMORY_BUILD=true -e PNPM_HOME=/pnpm -e SERVICE_VERSION="${SERVICE_VERSION:-}" "$NODE" \
  nice -n 19 bash -ec '
    npm install --global pnpm@12.15.0 >/dev/null
    if grep -q next-devtools-mcp package.json; then node .github/build/prepare-image-workspace.mjs; fi
    pnpm install --frozen-lockfile --child-concurrency=1 --network-concurrency=8 --store-dir /app/.store
    export npm_config_workspace_concurrency=1 SERVICE_VERSION="${SERVICE_VERSION:-callcenter-1}"
    bash brand/build.sh
    echo BUILD-COMPLETE'
