#!/usr/bin/env bash
# Sets Convex Auth env vars (JWT_PRIVATE_KEY, JWKS, SITE_URL) on a deployment
# if they are missing, and checks the Google OAuth ones (AUTH_GOOGLE_ID,
# AUTH_GOOGLE_SECRET) exist. Pass extra convex CLI flags, e.g. --prod.
# SITE_URL must be given as the first arg.
set -euo pipefail
SITE_URL_VALUE="$1"; shift || true
cd "$(dirname "$0")/.."
existing="$(npx convex env list "$@" 2>/dev/null | cut -d= -f1 || true)"
if ! grep -qx JWT_PRIVATE_KEY <<<"$existing" || ! grep -qx JWKS <<<"$existing"; then
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  node scripts/generate-jwt-keys.mjs --out "$tmp"
  npx convex env set "$@" JWT_PRIVATE_KEY -- "$(cat "$tmp/JWT_PRIVATE_KEY")" >/dev/null
  npx convex env set "$@" JWKS -- "$(cat "$tmp/JWKS")" >/dev/null
  echo "✓ JWT_PRIVATE_KEY and JWKS set"
else
  echo "✓ JWT_PRIVATE_KEY and JWKS already present"
fi
npx convex env set "$@" SITE_URL "$SITE_URL_VALUE" >/dev/null
echo "✓ SITE_URL=$SITE_URL_VALUE"
missing=()
for k in AUTH_GOOGLE_ID AUTH_GOOGLE_SECRET; do grep -qx "$k" <<<"$existing" || missing+=("$k"); done
if [ ${#missing[@]} -gt 0 ]; then
  echo "✖ Missing ${missing[*]} on this deployment. Google sign-in won't work until they're set:" >&2
  echo "  npx convex env set $* AUTH_GOOGLE_ID <client id>   (secret: dashboard → Settings → Environment Variables)" >&2
  exit 1
fi
echo "✓ AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET present"
