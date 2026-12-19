#!/usr/bin/env bash
# Gets a branch from GitHub, builds it here and starts it: update.sh [branch]
# The running version stays up until the build is done. A failed build changes nothing.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
home="$PWD"; branch="${1:-gemini-voice}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
exec 9>.update.lock; flock -n 9 || { echo "An update is already running."; exit 1; }
say() { echo "$(date +%H:%M:%S) $1"; }

cd src
nice -n 19 git fetch -q --depth 1 origin "$branch"
git reset -q --hard FETCH_HEAD
say "Building $branch at $(git log -1 --format='%h %s')"
rm -rf packages/*/dist apps/worker/dist apps/admin/.next/standalone apps/admin/.next/BUILD_ID brand/out
SERVICE_VERSION="callcenter-$(git rev-parse --short HEAD)"; export SERVICE_VERSION
bash brand/build-on-server.sh >/dev/null 9>&-

running() { [[ "$(podman inspect -f '{{.State.Running}}' callcenter-build 2>/dev/null)" == true ]]; }
next=apps/admin/.next; stuck=0
while running; do
  sleep 15
  # With this little memory, next build can write everything and then never exit.
  if [[ ! -d brand/out && -f $next/BUILD_ID && -f $next/standalone/apps/admin/server.js && -z "$(find $next -newermt '-4 minutes' -type f -print -quit)" ]]; then
    stuck=1; podman stop -t 5 callcenter-build >/dev/null 2>&1 || true
  fi
done
if [[ $stuck == 1 ]]; then
  say "The dashboard is built but its build didn't exit. Collecting the files."
  image="$(podman inspect -f '{{.ImageName}}' callcenter-build)"; podman rm -f callcenter-build >/dev/null
  podman run --rm --name callcenter-pack --memory 1700m --memory-swap 3900m --oom-score-adj 900 -v "$PWD:/app:z" -w /app \
    -e CI=1 -e PNPM_HOME=/pnpm -e SERVICE_VERSION -e npm_config_store_dir=/app/.store -e npm_config_child_concurrency=1 "$image" \
    nice -n 19 bash -ec 'npm install --global pnpm@12.15.0 >/dev/null; bash brand/pack.sh' 9>&-
elif [[ "$(podman inspect -f '{{.State.ExitCode}}' callcenter-build)" != 0 ]]; then
  podman logs --tail 40 callcenter-build 2>&1; say "The build failed. The running version is untouched."; exit 1
fi
[[ -s brand/out/VERSION && -f brand/out/admin/apps/admin/server.js ]] || { say "The build is incomplete. The running version is untouched."; exit 1; }

say "Starting $(cat brand/out/VERSION)"
cp --remove-destination brand/server/{*.sh,docker-compose.yml} "$home/"
cp --remove-destination brand/Dockerfile.server "$home/Dockerfile"
chmod 755 "$home"/*.sh
"$home/deploy.sh" 9>&-
say "UPDATE-COMPLETE"
