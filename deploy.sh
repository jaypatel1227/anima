#!/usr/bin/env bash
# Deploy Anima to Convex production: backend + Convex Auth env vars +
# static frontend (served at https://<deployment>.convex.site).
#
# Usage:
#   CONVEX_DEPLOY_KEY='prod:<deployment>|<secret>' ./deploy.sh
# or, with the Convex CLI logged in and the project linked (npx convex dev once):
#   ./deploy.sh            # targets the project's production deployment
set -euo pipefail
cd "$(dirname "$0")"

[ -d node_modules ] || npm ci

# --prod is only needed when using a logged-in CLI (no deploy key); a prod
# deploy key already targets production, and `env` commands follow it.
ENV_FLAGS=()
if [ -z "${CONVEX_DEPLOY_KEY:-}" ]; then
  ENV_FLAGS=(--prod)
fi

# 1) Work out the production site URL.
if [ -n "${CONVEX_DEPLOY_KEY:-}" ]; then
  # Key format: prod:<deployment-name>|<secret>
  DEPLOYMENT="${CONVEX_DEPLOY_KEY%%|*}"
  DEPLOYMENT="${DEPLOYMENT#*:}"
else
  DEPLOYMENT="$(npx convex function-spec --prod 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const u=JSON.parse(s).url;console.log(new URL(u).hostname.split(".")[0])}catch{}})')"
fi
if [ -z "$DEPLOYMENT" ]; then
  echo "Could not determine the production deployment name." >&2
  echo "Set CONVEX_DEPLOY_KEY, or export DEPLOYMENT=<name> and re-run." >&2
  exit 1
fi
SITE_URL="https://${DEPLOYMENT}.convex.site"
echo "▶ Production deployment: $DEPLOYMENT  ($SITE_URL)"

# 2) Convex Auth env vars (JWT_PRIVATE_KEY, JWKS generated only if missing).
./scripts/set-auth-env.sh "$SITE_URL" "${ENV_FLAGS[@]}"

# 3) Backend deploy (non-interactive).
npx convex deploy -y

# 4) Build with the prod VITE_CONVEX_URL and upload dist/ to the static-hosting
#    component (atomic switch; previous version stays live if anything fails).
npx @convex-dev/static-hosting deploy --skip-convex

echo ""
echo "✅ Live at $SITE_URL"
