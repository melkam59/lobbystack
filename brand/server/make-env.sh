#!/usr/bin/env bash
# Writes .env with new random passwords. Refuses to replace an existing one.
set -euo pipefail; umask 077; cd "$(dirname "${BASH_SOURCE[0]}")"; [[ ! -e .env ]] || { echo ".env already exists"; exit 1; }
D=callcenter.srv1912542.hstgr.cloud
{ echo "# Digital Construct Call Center settings. Keep this file private."
for n in POSTGRES_PASSWORD CALLCENTER_{MIGRATOR,AUTH,APP,WORKER,DISPATCHER,READONLY}_PASSWORD BETTER_AUTH_SECRET ENCRYPTION_KEY INTERNAL_SERVICE_SECRET INTERNAL_SERVICE_TOKEN OTP_HASH_SECRET WIDGET_SESSION_SECRET LOCAL_STORAGE_SIGNING_SECRET NUMBER_CLAIM_TOKEN_SECRET NUMBER_TRIAL_MARK_SECRET; do echo "$n=$(openssl rand -hex 32)"; done
cat <<X
CALLCENTER_PORT=3300
CALLCENTER_MAIL_PORT=8325
OPENAI_API_KEY=placeholder-replace-with-real-key
BETTER_AUTH_USE_SECURE_COOKIES=true
AUTH_TRUSTED_ORIGINS=http://localhost:3300
APP_BASE_URL=https://$D
BRAND_APP_NAME=Digital Construct Call Center
EMAIL_FROM=Digital Construct Call Center <no-reply@$D>
EMAIL_REPLY_TO=digitalconstructet@gmail.com
NEXT_PUBLIC_LANDING_SITE_URL=https://digitalconstruct.io
NEXT_PUBLIC_CONTACT_EMAIL=digitalconstructet@gmail.com
X
} > .env; echo "wrote .env"
