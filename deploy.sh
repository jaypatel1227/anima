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

ENV_FLAGS=(--prod)
# An empty exported value prevents the CLI from picking up a deploy key from dotenv.
export CONVEX_DEPLOY_KEY="${CONVEX_DEPLOY_KEY:-${CONVEX_DEPLOYMENT_TOKEN:-}}" CONVEX_DEPLOYMENT_TOKEN=
if [ -n "$CONVEX_DEPLOY_KEY" ]; then
  if [[ ! "$CONVEX_DEPLOY_KEY" =~ ^prod:([a-z0-9-]+)\|.+$ ]]; then
    echo "CONVEX_DEPLOY_KEY must be a production deployment key (prod:<deployment>|<secret>)." >&2
    exit 1
  fi
  DEPLOYMENT="${BASH_REMATCH[1]}"
  ENV_FLAGS=()
else
  if ! DEPLOYMENT="$(npx convex function-spec --prod | node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const host = new URL(JSON.parse(readFileSync(0, "utf8")).url).hostname;
    const match = host.match(/^([a-z0-9-]+)\.convex\.cloud$/);
    if (!match) process.exit(1);
    console.log(match[1]);
  ')"; then
    echo "Could not determine the production deployment. Link the Convex project or set CONVEX_DEPLOY_KEY." >&2
    exit 1
  fi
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
