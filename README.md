# Anima

Anima is an installable web app for logging meals, weigh-ins, and workouts. Quick-add calories or search Open Food Facts, plan training with reusable workout templates, and follow weight and training trends as your history grows. Google sign-in syncs your data across devices.

## Run locally

Use Node.js 24 (with `nvm`, run `nvm use`) and a Convex **development** deployment.

```sh
npm ci
npx convex dev
```

Log in to Convex and select or create a project when prompted. The CLI writes `VITE_CONVEX_URL` to `.env.local`. Keep it running to sync backend changes. For a fresh development deployment, configure Google sign-in once:

1. Create a **Web application** OAuth client in Google Cloud. Add the dev deployment's callback URL, `https://<dev-deployment>.convex.site/api/auth/callback/google`, to its authorized redirect URIs and `http://localhost:5173` to its authorized JavaScript origins. If the consent screen is in testing mode, add your Google account as a test user.
2. In the **dev deployment** settings in the Convex dashboard, set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` to that client's ID and secret.
3. Run `./scripts/set-auth-env.sh http://localhost:5173` to set the frontend return URL and provision `JWT_PRIVATE_KEY` and `JWKS` if the signing pair is missing or incomplete. Keep credentials out of Git.

In another terminal, run `npm run dev` and open [localhost:5173](http://localhost:5173). Google redirects through the Convex callback before sending you back to Vite.

## Checks

```sh
npm run typecheck  # React app, Vite config, and Convex functions
npm test           # deployment-script tests with a mock Convex CLI; no credentials required
npm run build      # Vite production bundle and service worker in dist/
npm run test:backend
```

Run the backend smoke test only against a configured dev deployment. It uses the Convex CLI to create throwaway accounts, exercises the app's data flows, and deletes those accounts on success. Food search in this test needs Open Food Facts to be reachable.

For a browser smoke test against a deployed build, run `npx playwright install chromium`, then:

```sh
BASE_URL=https://<deployment>.convex.site GOOGLE_CLIENT_ID=<oauth-client-id> node scripts/verify-live.mjs
```

Replace the placeholders before running. This checks the Google redirect and the main logging flows with a throwaway account. It requires CLI access to the target deployment and writes test data.

## Deploy

Convex hosts both the backend and the built PWA. Before deploying, confirm the linked Convex project's **production** deployment and verify that:

- `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set on that deployment.
- The Google OAuth client authorizes the production origin, `https://<deployment>.convex.site`, and its callback, `https://<deployment>.convex.site/api/auth/callback/google`. If either the deployment URL or OAuth client changed during the account move, update these settings first.

From the linked project run `npm run deploy`. To deploy with a production key (`prod:<deployment>|…`), pass `CONVEX_DEPLOY_KEY` in the shell environment or inject it from the CI secret store, then run the same command. The deploy script does not read keys from dotenv files.

The script sets the production auth return URL and provisions signing keys if needed, deploys the Convex functions, then builds and uploads the frontend with `@convex-dev/static-hosting`. The frontend is built against the production backend URL. The static host serves the SPA at the site root; [`convex/http.ts`](convex/http.ts) also registers the OAuth and well-known routes there.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/` | React screens, reusable components, client utilities, and CSS |
| `convex/` | Schema, authentication, queries and mutations, food search, analytics, and static hosting |
| `shared/` | Defaults used by the frontend and backend |
| `public/` | PWA icons and brand assets; regenerate with `npm run icons` |
| `scripts/` | Auth setup, smoke tests, and asset tooling |
| [`archive/`](archive/README.md) | Historical import and backfill tools, not deployed |
