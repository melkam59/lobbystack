#!/usr/bin/env bash
# Saves your OpenAI key (typed hidden) and restarts Digital Construct Call Center on OpenAI.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
printf 'Paste your OpenAI API key (it stays hidden), then press Enter: '
IFS= read -rs key; echo
key="$(printf '%s' "$key" | tr -d '[:space:]')"
[[ "$key" =~ ^sk-[A-Za-z0-9_-]{20,}$ ]] || { echo "That doesn't look like an OpenAI key (they start with sk-). Nothing changed."; exit 1; }
code="$(printf 'Authorization: Bearer %s\n' "$key" | curl -sS -o /dev/null -w '%{http_code}' --max-time 20 -H @- https://api.openai.com/v1/models || true)"
[[ "$code" == 200 ]] || { echo "OpenAI did not accept the key (HTTP $code). Nothing changed."; exit 1; }
umask 077; tmp="$(mktemp .env.XXXXXX)"
grep -vE '^(OPENAI_API_KEY|VOICE_PROVIDER|AI_CHAT_(API_KEY|BASE_URL|MODEL|PROVIDER_NAME)|AI_EMBEDDING_(API_KEY|BASE_URL|MODEL|PROVIDER_NAME))=' .env > "$tmp"; printf 'OPENAI_API_KEY=%s\n' "$key" >> "$tmp"; mv "$tmp" .env
echo "Key accepted. Restarting..."
docker compose up -d --pull never --wait --wait-timeout 180 >/dev/null 2>&1 || { echo "Saved, but it didn't come back up. Try: callcenter status"; exit 1; }
echo "Done. Calls and chat can use OpenAI now."
