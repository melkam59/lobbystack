#!/usr/bin/env bash
# Gives Digital Construct Call Center a public https address on this server. Safe to run again.
#   1. CyberPanel: creates the child domain and its Let's Encrypt certificate
#   2. OpenLiteSpeed: sends that domain to 127.0.0.1:3300 and forces https
# Only this domain's own vhost file is edited; it is backed up first and put
# back if the site doesn't answer.
set -euo pipefail
MASTER="srv1912542.hstgr.cloud"; DOMAIN="callcenter.${MASTER}"; PORT=3300
LSWS=/usr/local/lsws; VHCONF="$LSWS/conf/vhosts/$DOMAIN/vhost.conf"; TS="$(date +%Y%m%d-%H%M%S)"
[[ $EUID -eq 0 ]] || { echo "Run me with sudo."; exit 1; }
step() { printf '\n==> %s\n' "$1"; }
health() { curl -fsS --max-time 20 "$@" 2>/dev/null | grep -q '"ok":true'; }

step "Checking Digital Construct Call Center is running"
health -H "Host: $DOMAIN" "http://127.0.0.1:$PORT/api/health/ready" || { echo "It isn't answering on port $PORT. Start it first (callcenter). Nothing changed."; exit 1; }
echo "    ok"

step "Creating $DOMAIN in CyberPanel"
if [[ -f "$VHCONF" ]]; then echo "    already exists"; else
  OWNER="$(cyberpanel listWebsitesJson 2>/dev/null | python3 -I -c '
import sys, json
try:
    s = json.loads(sys.stdin.read()); s = json.loads(s) if isinstance(s, str) else s
    print(next((x.get("admin") or "admin" for x in s if x.get("domain") == sys.argv[1]), "admin"))
except Exception: print("admin")' "$MASTER")"
  cyberpanel createChild --masterDomain "$MASTER" --childDomain "$DOMAIN" --owner "$OWNER" --php 8.3
  [[ -f "$VHCONF" ]] || { echo "CyberPanel did not create the site. Nothing else changed."; exit 1; }
fi

step "Getting the certificate"
CERT="/etc/letsencrypt/live/$DOMAIN/fullchain.pem"
real_cert() { [[ -f "$CERT" ]] && openssl x509 -in "$CERT" -noout -issuer | grep -q "Let's Encrypt"; }
real_cert || cyberpanel issueSSL --domainName "$DOMAIN" || true
real_cert && echo "    Let's Encrypt certificate ready" || echo "    WARNING: no trusted certificate yet; continuing"

step "Pointing $DOMAIN at Digital Construct Call Center"
cp -a "$VHCONF" "$VHCONF.bak.callcenter.$TS"
python3 -I - "$VHCONF" "$DOMAIN" "$PORT" <<'PY'
import re, sys
path, domain, port = sys.argv[1:4]
src = open(path).read(); added = []
def add(name, block):
    global src
    src = src.rstrip() + "\n\n" + block + "\n"; added.append(name)
if "/.well-known/acme-challenge" not in src:
    add("certificate renewal path", """context /.well-known/acme-challenge {
  location                /usr/local/lsws/Example/html/.well-known/acme-challenge
  allowBrowse             1

  rewrite  {
     enable                  0
  }
  addDefaultCharset       off
}""")
if "extprocessor callcenter" not in src:
    add("proxy target", f"""extprocessor callcenter {{
  type                    proxy
  address                 127.0.0.1:{port}
  maxConns                100
  pcKeepAliveTimeout      60
  initTimeout             60
  retryTimeout            0
  respBuffer              0
}}""")
if re.search(r"^context\s+/\s*\{", src, re.M) is None:
    add("proxy rule", """context / {
  type                    proxy
  handler                 callcenter
  addDefaultCharset       off
}""")
if "websocket /api/voice/live/socket" not in src:
    add("call audio", f"""websocket /api/voice/live/socket {{
  address                 127.0.0.1:{port}
}}""")
rule = ("  rules                   <<<END_rules\nRewriteCond %{HTTPS} !on\n"
        f"RewriteRule ^(.*)$ https://{domain}%{{REQUEST_URI}} [R=301,L]\n  END_rules\n")
if "RewriteCond %{HTTPS}" not in src:
    m = re.search(r"^rewrite\s*\{[^}]*?(?=^\})", src, re.M | re.S)
    if m and "rules" not in m.group(0):
        b = m.group(0)
        b = re.sub(r"^(\s*enable\s+)\S+", r"\g<1>1", b, count=1, flags=re.M) if "enable" in b else b.rstrip("\n") + "\n  enable                  1\n"
        src = src[:m.start()] + b.rstrip("\n") + "\n" + rule + src[m.end():]; added.append("https redirect")
    else:
        add("https redirect", "rewrite  {\n  enable                  1\n" + rule + "}")
open(path, "w").write(src)
print("    added:", ", ".join(added) or "nothing (already set up)")
PY
"$LSWS/bin/lswsctrl" restart >/dev/null 2>&1 || true

step "Testing"
ok=0; for _ in 1 2 3 4 5 6; do sleep 3; health -k --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health/ready" && { ok=1; break; }; done
if [[ $ok != 1 ]]; then
  echo "    It didn't answer. Putting the old site settings back."
  cp -a "$VHCONF.bak.callcenter.$TS" "$VHCONF"; "$LSWS/bin/lswsctrl" restart >/dev/null 2>&1 || true
  tail -15 "$LSWS/logs/error.log" | grep -i callcenter || true; exit 1
fi
if health --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health/ready"; then printf '\nDone: https://%s/\n' "$DOMAIN"
else printf '\nThe site works, but its certificate is not trusted yet. Run this again in a few minutes.\n'; exit 1; fi
