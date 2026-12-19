#!/usr/bin/env bash
# Saves your Gemini key (typed hidden) and runs calls, chat and knowledge search on Gemini.
# To go back to OpenAI, run set-key.sh.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
API=https://generativelanguage.googleapis.com/v1beta
printf 'Paste your Gemini API key (it stays hidden), then press Enter: '
IFS= read -rs key; echo
key="$(printf '%s' "$key" | tr -d '[:space:]')"
[[ "$key" =~ ^[A-Za-z0-9._-]{30,}$ ]] || { echo "That doesn't look like a Gemini key. Copy it from https://aistudio.google.com/apikey. Nothing changed."; exit 1; }
code="$(printf 'x-goog-api-key: %s\n' "$key" | curl -sS -o /dev/null -w '%{http_code}' --max-time 20 -H @- "$API/models?pageSize=1" || true)"
[[ "$code" == 200 ]] || { echo "Google did not accept the key (HTTP $code). Nothing changed."; exit 1; }
umask 077; tmp="$(mktemp .env.XXXXXX)"
grep -vE '^(VOICE_PROVIDER|GEMINI_API_KEY|AI_CHAT_(API_KEY|BASE_URL|MODEL|PROVIDER_NAME)|AI_EMBEDDING_(API_KEY|BASE_URL|MODEL|PROVIDER_NAME))=' .env > "$tmp"
cat >> "$tmp" <<EOF
VOICE_PROVIDER=gemini
GEMINI_API_KEY=$key
AI_CHAT_API_KEY=$key
AI_CHAT_BASE_URL=$API/openai
AI_CHAT_MODEL=gemini-helium
AI_CHAT_PROVIDER_NAME=gemini
AI_EMBEDDING_API_KEY=$key
AI_EMBEDDING_BASE_URL=$API/openai
AI_EMBEDDING_MODEL=gemini-embedding-001
AI_EMBEDDING_PROVIDER_NAME=gemini
EOF
mv "$tmp" .env
echo "Key accepted. Restarting..."
docker compose up -d --pull never --wait --wait-timeout 180 >/dev/null 2>&1 || { echo "Saved, but it didn't come back up. Try: callcenter status"; exit 1; }
echo "Done. Calls, chat and knowledge search run on Gemini now."
