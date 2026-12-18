#!/usr/bin/env bash
# Usage: scripts/set-auth-env.sh <site-url> [--prod]
set -euo pipefail
SITE_URL_VALUE="${1:?Usage: scripts/set-auth-env.sh <site-url> [--prod]}"; shift
cd "$(dirname "$0")/.."
existing="$(npx convex env list "$@" | cut -d= -f1)"
missing=()
for k in AUTH_GOOGLE_ID AUTH_GOOGLE_SECRET; do grep -qx "$k" <<<"$existing" || missing+=("$k"); done
if [ ${#missing[@]} -gt 0 ]; then
  echo "✖ Missing ${missing[*]}. Set the Google OAuth credentials in the Convex deployment's environment variables." >&2
  exit 1
fi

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
echo "✓ AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET present"
