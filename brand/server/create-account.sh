#!/usr/bin/env bash
# Creates a login for Digital Construct Call Center.
# Sign-up on the public address is closed until Cloudflare Turnstile (the "are you human" check)
# is set up, so this uses a short-lived private copy of the app that nothing outside can reach.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PATH="$PWD/bin:$PATH" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
NAME=callcenter-account-setup
read -rp 'Email: ' email
echo 'Password rules: 8 or more characters, at least one number (0-9), at least one symbol (like ! @ # -).'
while :; do
  printf 'Password (stays hidden): '; IFS= read -rs password || { echo; exit 1; }; echo
  missing=()
  (( ${#password} >= 8 )) || missing+=("it has only ${#password} characters, it needs 8")
  [[ "$password" =~ [0-9] ]] || missing+=("it has no number")
  [[ "$password" =~ [^A-Za-z0-9[:space:]] ]] || missing+=("it has no symbol, like ! or @")
  if (( ${#missing[@]} )); then echo "Not strong enough:"; printf '  - %s\n' "${missing[@]}"; continue; fi
  printf 'Same password again: '; IFS= read -rs again || { echo; exit 1; }; echo
  [[ "$password" == "$again" ]] && break
  echo "Those two don't match. Try again."
done
trap 'podman rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
podman rm -f "$NAME" >/dev/null 2>&1 || true
echo "Creating your account (about 10 seconds)..."
docker compose run -d --rm --no-deps --name "$NAME" -e APP_BASE_URL=http://localhost:3000 -e AUTH_TRUSTED_ORIGINS= \
  -e BETTER_AUTH_USE_SECURE_COOKIES=false admin >/dev/null 2>&1 || { echo "Couldn't start the private copy. Nothing changed."; exit 1; }
printf '%s\n%s\n' "$email" "$password" | podman exec -i "$NAME" node -e '
const [email, password] = require("fs").readFileSync(0, "utf8").split("\n").map((v, i) => i ? v : v.trim().toLowerCase());
const app = "http://localhost:3000", mail = "http://mailpit:8025/api/v1", wait = (ms) => new Promise((r) => setTimeout(r, ms));
const stop = (text) => { console.log(text); process.exit(1); };
const post = async (path, body) => { const r = await fetch(app + path, { method: "POST", headers: { "content-type": "application/json", origin: app }, body: JSON.stringify(body) });
  return { ok: r.ok, body: await r.json().catch(() => ({})) }; };
(async () => {
  for (let i = 0; ; i++) { if (await fetch(app + "/api/health/ready").then((r) => r.ok, () => false)) break; if (i > 45) stop("The private copy did not start. Nothing changed."); await wait(1000); }
  const made = await post("/api/auth/sign-up/email", { name: email.split("@")[0], email, password, preferredLocale: "en" });
  if (!made.ok) stop("Not created: " + (made.body.message || made.body.code || "unknown error"));
  for (let i = 0; i < 40; i++) {
    const found = await fetch(mail + "/search?query=" + encodeURIComponent("to:\"" + email + "\"")).then((r) => r.json());
    if (found.messages?.length) {
      const text = (await fetch(mail + "/message/" + found.messages[0].ID).then((r) => r.json())).Text;
      const otp = text.match(/\b\d{6}\b/)?.[0];
      if (!otp) stop("The account exists, but its email had no code in it.");
      const done = await post("/api/auth/email-otp/verify-email", { email, otp });
      if (!done.ok) stop("The account exists, but confirming it failed: " + (done.body.message || done.body.code));
      console.log("Done. You can log in now with " + email); return;
    }
    await wait(1000);
  }
  stop("The account exists, but its confirmation email never arrived.");
})().catch((e) => stop("Failed: " + e.message));'
