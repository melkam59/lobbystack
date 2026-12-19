#!/usr/bin/env bash
# The phone gateway behind the dashboard's phone lines (a SIP trunk, such as Ethio Telecom's). Calls run on Gemini.
# Connect a line in the dashboard: an agent's Phone page, "Your own phone line".
#   phone-line.sh status   shows whether each line is connected
#   phone-line.sh test     places a silent test call from the gateway to the agent
#   phone-line.sh tester   turns a test login for a softphone app on or off
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
umask 077
get() { { grep -E "^$1=" .env || true; } | tail -1 | cut -d= -f2-; }
put() { local tmp; tmp="$(mktemp .env.XXXXXX)"; { grep -vE "^$1=" .env || true; } > "$tmp"; printf '%s=%s\n' "$1" "$2" >> "$tmp"; mv "$tmp" .env; }
pbx() { podman exec callcenter-sip-1 asterisk -rx "$1"; }

case "${1:-status}" in
  status)
    [[ -n "$(get GEMINI_API_KEY)" ]] || echo "Note: phone calls run on Gemini, and no Gemini key is saved yet. Add it with set-gemini-key.sh."
    pbx "pjsip show registrations" | grep -E "registration|Registered|Rejected|Unregistered|No objects" || true
    pbx "pjsip show contacts" | grep -E "Contact:" || echo "No phone line or softphone is connected."
    ;;
  test)
    echo "Calling the agent from the gateway for 20 seconds..."
    pbx "channel originate Local/s@from-tester application Wait 20" >/dev/null
    sleep 22
    docker compose logs --since 40s worker 2>/dev/null | grep -E '"live\.(greeting|closed)"|phone call' | cut -c1-400 || true
    echo "If a live.closed line shows above, the agent answered. The dashboard lists the call."
    ;;
  tester)
    current="$([[ -n "$(get SIP_TEST_PASSWORD)" ]] && echo y || echo n)"
    read -rp "Turn on a test login for a softphone app? (y/n) [$current]: " answer
    answer="${answer:-$current}"
    if [[ "$answer" == y* ]]; then
      [[ -n "$(get SIP_TEST_PASSWORD)" ]] || put SIP_TEST_PASSWORD "$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28)"
    else
      put SIP_TEST_PASSWORD ""
    fi
    docker compose up -d --pull never --wait --wait-timeout 180 worker >/dev/null 2>&1 || { echo "Saved, but it didn't come back up. Try: callcenter status"; exit 1; }
    [[ "$answer" == y* ]] || { echo "The test login is off."; exit 0; }
    cat <<X
Softphone test login (Linphone, Zoiper and others). It works once a line is connected in the dashboard.
  Server:   $(get SIP_PUBLIC_ADDRESS)
  Username: tester
  Password: $(get SIP_TEST_PASSWORD)
  Transport: UDP. Call any number and the agent answers.
The server's firewall must let the calls in first. Run these once, with sudo:
  sudo firewall-cmd --permanent --add-port=5060/udp --add-port=10000-10100/udp && sudo firewall-cmd --reload
X
    ;;
  *) echo "Usage: phone-line.sh [status|test|tester]"; exit 1 ;;
esac
