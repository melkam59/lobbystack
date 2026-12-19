#!/usr/bin/env bash
# Connects a phone line (a SIP trunk, such as Ethio Telecom's) to the agent. Calls run on Gemini.
#   phone-line.sh          asks for the line's details and starts the gateway
#   phone-line.sh status   shows whether the line is connected
#   phone-line.sh test     places a silent test call from the gateway to the agent
#   phone-line.sh off      stops the gateway
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
umask 077
get() { { grep -E "^$1=" .env || true; } | tail -1 | cut -d= -f2-; }
put() { local tmp; tmp="$(mktemp .env.XXXXXX)"; { grep -vE "^$1=" .env || true; } > "$tmp"; printf '%s=%s\n' "$1" "$2" >> "$tmp"; mv "$tmp" .env; }
pbx() { podman exec callcenter-sip-1 asterisk -rx "$1"; }
sql() { podman exec -i callcenter-postgres-1 psql -U postgres -d callcenter -At -v ON_ERROR_STOP=1 "$@"; }
secret() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 28; }

write_settings() {
  local number host user password test_password token ip
  number="$(get SIP_NUMBER)"; host="$(get SIP_HOST)"; user="$(get SIP_USER)"; password="$(get SIP_PASSWORD)"
  test_password="$(get SIP_TEST_PASSWORD)"; token="$(get SIP_GATEWAY_TOKEN)"
  ip="$(ip -4 route get 1.1.1.1 | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')"
  # Asterisk reads ; as the start of a comment.
  password="${password//;/\\;}"
  local address="${host%%:*}"
  mkdir -p sip
  printf '[modules]\nautoload=yes\nnoload=chan_iax2.so\nnoload=res_hep.so\nnoload=res_hep_pjsip.so\nnoload=res_hep_rtcp.so\n' > sip/modules.conf
  printf '[general]\n[logfiles]\nconsole => notice,warning,error\n' > sip/logger.conf
  printf '[general]\nrtpstart=10000\nrtpend=10100\n' > sip/rtp.conf
  {
    cat <<X
[global]
type=global
user_agent=CallCenter

[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0:5060
external_media_address=$ip
external_signaling_address=$ip
X
    if [[ -n "$host" ]]; then
      cat <<X

[line]
type=endpoint
context=from-line
disallow=all
allow=alaw,ulaw
aors=line-aor
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes
${user:+outbound_auth=line-auth}
${user:+from_user=$user}
from_domain=$address

[line-aor]
type=aor
contact=sip:$host
qualify_frequency=30

[line-identify]
type=identify
endpoint=line
match=$address
X
      [[ -z "$user" ]] || cat <<X

[line-auth]
type=auth
auth_type=userpass
username=$user
password=$password

[line-registration]
type=registration
outbound_auth=line-auth
server_uri=sip:$host
client_uri=sip:$user@$host
contact_user=${number#+}
retry_interval=60
expiration=300
X
    fi
    [[ -z "$test_password" ]] || cat <<X

[tester]
type=endpoint
context=from-tester
disallow=all
allow=alaw,ulaw
auth=tester-auth
aors=tester
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes

[tester-auth]
type=auth
auth_type=userpass
username=tester
password=$test_password

[tester]
type=aor
max_contacts=1
remove_existing=yes
X
  } > sip/pjsip.conf
  cat > sip/extensions.conf <<X
[general]
static=yes
writeprotect=yes

[from-line]
exten => _X.,1,Gosub(agent,s,1(\${EXTEN}))
exten => _+X.,1,Gosub(agent,s,1(\${EXTEN}))
exten => s,1,Gosub(agent,s,1($number))

[from-tester]
exten => _X.,1,Gosub(agent,s,1($number))
exten => _+X.,1,Gosub(agent,s,1($number))
exten => s,1,Gosub(agent,s,1($number))

; Asks the worker to answer. Its reply is the id the call's audio connects with.
[agent]
exten => s,1,Set(CURLOPT(conntimeout)=3)
 same => n,Set(CURLOPT(httptimeout)=10)
 same => n,Set(LINE=\${CURL(http://127.0.0.1:$(get SIP_WORKER_PORT | grep . || echo 3302)/internal/sip/incoming,token=$token&to=\${URIENCODE(\${ARG1})}&from=\${URIENCODE(\${CALLERID(num)})}&call=\${URIENCODE(\${UNIQUEID})})})
 same => n,GotoIf(\$[\${LEN(\${LINE})} != 36]?busy)
 same => n,Answer()
 same => n,AudioSocket(\${LINE},127.0.0.1:$(get SIP_AUDIO_HOST_PORT | grep . || echo 3303))
 same => n,Hangup()
 same => n(busy),Hangup(17)
X
  chmod 700 sip; chmod 600 sip/*
}

start() {
  docker compose --profile sip up -d --pull missing --wait --wait-timeout 180 >/dev/null 2>&1 || { echo "Saved, but it didn't come back up. Try: callcenter status"; exit 1; }
  podman restart callcenter-sip-1 >/dev/null
}

case "${1:-setup}" in
  status)
    pbx "pjsip show registrations" | grep -E "line-registration|Registered|Rejected|Unregistered|No objects" || true
    pbx "pjsip show contacts" | grep -E "Contact:" || echo "No phone line or softphone is connected."
    exit 0 ;;
  test)
    echo "Calling the agent from the gateway for 20 seconds..."
    pbx "channel originate Local/s@from-tester application Wait 20" >/dev/null
    sleep 22
    docker compose logs --since 40s worker 2>/dev/null | grep -E '"live\.(greeting|closed)"|phone call' | cut -c1-400 || true
    echo "If a live.closed line shows above, the agent answered. The dashboard lists the call."
    exit 0 ;;
  off)
    put COMPOSE_PROFILES ""
    podman rm -f callcenter-sip-1 >/dev/null 2>&1 || true
    echo "The phone gateway is off."
    exit 0 ;;
  setup) ;;
  *) echo "Usage: phone-line.sh [status|test|off]"; exit 1 ;;
esac

[[ -n "$(get GEMINI_API_KEY)" ]] || echo "Note: phone calls run on Gemini, and no Gemini key is saved yet. Add it with set-gemini-key.sh."
ask() { local answer; read -rp "$1${2:+ [$2]}: " answer; printf '%s' "${answer:-$2}" | tr -d '[:space:]'; }

number="$(ask "Your phone number with the country code, like +251111234567" "$(get SIP_NUMBER)")"
[[ "$number" =~ ^\+[0-9]{7,15}$ ]] || { echo "Write the number with + and the country code. Nothing changed."; exit 1; }
echo "The next three come from the phone company. Leave the server address empty if you don't have them yet."
host="$(ask "SIP server address" "$(get SIP_HOST)")"
[[ -z "$host" || "$host" =~ ^[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || { echo "That doesn't look like a server address. Nothing changed."; exit 1; }
user=""; password=""
if [[ -n "$host" ]]; then
  user="$(ask "SIP username (empty if they allow our server's address instead)" "$(get SIP_USER)")"
  [[ "$user" =~ ^[A-Za-z0-9+._@-]*$ ]] || { echo "That username has characters a SIP username can't. Nothing changed."; exit 1; }
  if [[ -n "$user" ]]; then
    printf 'SIP password (it stays hidden; Enter keeps the saved one): '; IFS= read -rs password; echo
    password="${password:-$(get SIP_PASSWORD)}"
    [[ -n "$password" && "$password" != *$'\n'* ]] || { echo "A password is needed with a username. Nothing changed."; exit 1; }
  fi
fi
tester="$(ask "Turn on a test login for a softphone app? (y/n)" "$([[ -n "$(get SIP_TEST_PASSWORD)" ]] && echo y || echo n)")"

# The number belongs to a business, whose agent answers it.
mapfile -t businesses < <(sql -F ' | ' -c "select id, name from businesses order by created_at")
[[ ${#businesses[@]} -gt 0 ]] || { echo "No business yet. Create your account and finish its setup in the dashboard first. Nothing changed."; exit 1; }
choice=1
if [[ ${#businesses[@]} -gt 1 ]]; then
  for i in "${!businesses[@]}"; do echo "  $((i + 1)). ${businesses[$i]#* | }"; done
  choice="$(ask "Which business answers this number? (1-${#businesses[@]})" 1)"
  [[ "$choice" =~ ^[0-9]+$ && "$choice" -ge 1 && "$choice" -le ${#businesses[@]} ]] || { echo "Pick a number from the list. Nothing changed."; exit 1; }
fi
business="${businesses[$((choice - 1))]%% | *}"
owner="$(sql -v num="$number" -v biz="$business" <<'X'
insert into phone_numbers (business_id, agent_id, e164, provider_phone_id, carrier, voice_enabled, sms_enabled, status)
select :'biz'::uuid, a.id, :'num', 'sip:' || :'num', 'sip_trunk', true, false, 'active'
from agents a where a.business_id = :'biz'::uuid and a.is_default
on conflict do nothing;
select business_id from phone_numbers where e164 = :'num' and status <> 'reclaimed';
X
)"
[[ "$owner" == *"$business"* ]] || { echo "That number couldn't be given to the business. Another business may have it. Nothing else changed."; exit 1; }

put SIP_NUMBER "$number"; put SIP_HOST "$host"; put SIP_USER "$user"; put SIP_PASSWORD "$password"
put SIP_COUNTRY_CODE "$(get SIP_COUNTRY_CODE | grep . || echo 251)"
[[ -n "$(get SIP_GATEWAY_TOKEN)" ]] || put SIP_GATEWAY_TOKEN "$(secret)"
if [[ "$tester" == y* ]]; then [[ -n "$(get SIP_TEST_PASSWORD)" ]] || put SIP_TEST_PASSWORD "$(secret)"; else put SIP_TEST_PASSWORD ""; fi
put COMPOSE_PROFILES sip
write_settings
echo "Saved. Starting the phone gateway..."
start
sleep 6
echo "Done. $number is answered by: ${businesses[$((choice - 1))]#* | }"
ip="$(ip -4 route get 1.1.1.1 | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')"
if [[ -n "$host" && -n "$user" ]]; then pbx "pjsip show registrations" | grep -E "line-registration" || true; fi
[[ -n "$host" ]] || echo "No phone company details yet. Run this again when you have them."
if [[ "$tester" == y* ]]; then
  cat <<X

Softphone test login (Linphone, Zoiper and others):
  Server:   $ip
  Username: tester
  Password: $(get SIP_TEST_PASSWORD)
  Transport: UDP. Call any number and the agent answers.
The server's firewall must let the calls in first. Run these once, with sudo:
  sudo firewall-cmd --permanent --add-port=5060/udp --add-port=10000-10100/udp && sudo firewall-cmd --reload
X
fi
