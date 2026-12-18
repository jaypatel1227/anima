# anima

**Anima**: a precise, dark calorie, weight and workout tracker. Installable PWA, per-user
data synced across phone and desktop through Convex.

## Stack

- Vite 7 + React 19 + TypeScript, hand-written CSS design system (`src/styles.css`),
  dark only, glass on near-black (see *Design* below). One typeface: **Switzer** variable (Fontshare, ITF Free Font License,
  self-hosted from `src/assets/fonts/`; license text alongside). Its figures are
  tabular by default and every number also gets `tabular-nums`. framer-motion (sheets
  only), lucide icons.
- Convex backend (`convex/`), Convex Auth with **Google sign-in only** (no passwords anywhere; see *Auth* below).
- Food search: Open Food Facts (search-a-licious API with legacy `cgi/search.pl`
  fallback, barcode lookup via `api/v2/product/<code>`), called from the
  `food:search` Convex action.
- Hosting: `@convex-dev/static-hosting` serves `dist/` from the Convex deployment
  at `https://<deployment>.convex.site`.
- PWA: `vite-plugin-pwa` (generateSW). Manifest, maskable icons, offline app shell.

## Features

- **Today**: calories remaining (big number + thin progress bar), eaten / goal /
  burned, one row per *tracked* macro, a **Log food** button (quick add), today's
  planned workout with **Start** / **Resume**, latest weight + 7-day change, and the
  food log grouped by meal (unnamed quick adds read "Quick add", with the time).
  Date switcher for past days. Desktop shows quick add inline next to the log.
- **Food**: quick add is the default: one big numeric calories field, optional label,
  optional macros (only the tracked ones), meal pre-picked by time of day, one tap to
  save. **Search foods** (secondary tab/link): Open Food Facts search, barcode lookup,
  gram picker, recent/frequent foods for one-tap re-add. Tap any entry to edit/delete.
- **Macros are optional**: Settings has an on/off switch per macro (default: protein
  on, carbs and fat off). Off macros disappear from Today, forms, targets and food
  detail; with all off the macro block is gone. Logged values stay in the DB
  (editing an entry never touches hidden macros).
- **Workout templates + weekly plan**: templates hold ordered exercises (strength:
  target sets × reps, optional weight; cardio: target minutes/distance). Each weekday
  (Mon–Sun) gets a template or rest; one template can cover several days. Manage both
  in Workouts → Plan. **Start** creates a session prefilled from the template (target
  reps/weight, falling back to last time's numbers) with a *Previous* column per set;
  tick each set to confirm. Active sessions autosave; **Finish** keeps only confirmed
  sets. Free-form sessions still work (Log workout).
- **Weight**: one weigh-in per day (re-logging replaces), chart with 7/30/90-day ranges,
  time-aware exponentially smoothed trend, optional goal line, history with deltas.
- **Workouts**: history, last-7-days stats, per-exercise progress (best set and Epley
  e1RM). Optional "eat back exercise" adds burned kcal to the day's budget.
- **Analytics** (tab appears only once there is something to analyse: ≥ 7 weigh-ins over ≥ 14 days,
  ≥ 4 finished sessions, or ≥ 5 full food days in the last 28; `analytics:available`). Each insight hides
  on its own when its data is thin (thresholds in `convex/analytics.ts` `T`):
  - *Weight*: smoothed trend, 30-day rate (needs 4 weigh-ins over 14+ days in the window) and 90-day rate
    (6 over 45+ days) per week, chart 90D/1Y/All, 7-day average (3+ weigh-ins), all-time low/high, change
    since the first weigh-in.
  - *Training* (≥ 4 sessions): sessions/week (last 12 weeks, or since the first session), current and best
    week streak, all-time count; weekly volume/sets/sessions bars (≥ 3 active weeks of 12); sets per muscle
    group per week (4 weeks, else 12; ≥ 3 sessions; groups from exercise names); weekday distribution
    (≥ 8 sessions); by workout title (≥ 2 titles). When the last session is > 28 days old the windows end at
    it and say so.
  - *Strength*: top 4 lifts (≥ 4 sessions each) with Epley e1RM line, best set, 90-day change; PRs in the
    last 30 days (a new best e1RM after ≥ 3 earlier sessions of that lift).
  - *Food* (≥ 5 full days, i.e. ≥ 800 kcal, in the last 28; today excluded): average vs goal, under/within
    ±10%/over, protein average and days at target; estimated maintenance (≥ 14 full days + 6 weigh-ins over
    14+ days: intake − trend change × 7,700 kcal/kg); weekly intake-vs-weight-change correlation (≥ 8 weeks).
  - Cheap reads: `analytics:summary` reads weigh-ins, the derived `sessionStats` table (one compact row per
    finished session, synced in `convex/exerciseLog.ts`), exercise names and 112 days of food, and returns
    aggregates.
- **Weight picker** for set weights (sessions) and template target weights: tap the cell to open a
  horizontal ruler under the row. A per-exercise **lb/kg** toggle sets the stepping unit (lb: 2.5 below 40,
  5 from 40; kg: 1.25 below 20, 2.5 from 20), remembered per exercise in `exercisePrefs` (synced) with a
  localStorage cache; default follows Settings units. Both units are shown (active primary, exact to 0.01;
  the other to 0.1) and update live while the ruler moves; the value commits when it settles. Tap the big
  number to type an exact value in the active unit (not snapped). Touch: native momentum + snap; mouse: drag
  with inertia, wheel; keyboard: ←/→ one stop, PgUp/PgDn four, Home/End, Enter = Done; `role=slider` with
  `aria-valuetext` in both units; −/+ buttons; reduced motion = no smooth scroll/inertia. Stored as kg
  (`lb × 0.45359237`).
- **Settings**: calorie goal, goal weight, macro switches + targets, units (lb·mi /
  kg·km), eat back exercise, sign out, delete account (erases every row and the Google link).

Data model (`convex/schema.ts`): `profiles` (incl. optional `trackProtein/Carbs/Fat`),
`foodEntries` (`name` may be `""` for an unnamed quick add; macros optional), `weights`,
`workouts` (optional `templateId`, `status: active|done`, per-set `done`),
`workoutTemplates`, `weekPlans` (7 template ids or null, Monday first)
`sessionStats` (derived, one compact row per finished session for Analytics), `exercisePrefs` (per-exercise picker unit),
`exerciseLog` / `exerciseNames` (derived from `workouts` by `convex/exerciseLog.ts` on every
session write: one row per exercise per session with its completed sets, best set and e1RM, and
distinct names with counts, so progress, "last time" and autocomplete read a few rows by index
instead of every session)
(+ Convex Auth tables). Workout history is paginated (`workouts:historyPage`, 20 at a time);
the 7-day stats read `workouts:since`. Log tables are indexed `by_user_date` (`userId`, `date`),
`foodEntries` also `by_user_created`; `profiles`, `workoutTemplates`, `weekPlans` `by_user`. Dates are local `YYYY-MM-DD` strings plus
timestamps; weights/lifts are stored in kg and distances in km, converted for display.
Every query/mutation checks `getAuthUserId` and ownership.

## Design

- **Two scenes.** *Ambient* (Today + sign-in) shows the breathing light and a bold hero;
  *focus* (Food, Workouts, Weight, Settings, and any open sheet) is a static `#09090c` base
  with crisp near-opaque panels. `src/lib/scene.ts` sets `data-scene` / `data-sheet` on `<html>`.
- **Accent:** periwinkle `#aab4ff` with ice-teal `#8fd9e6`; gradient
  `#9da6ff → #a9c4ff → #8fd9e6` on progress bars, the hero number and the active tab hairline.
  Primary buttons are frosted gradients (`rgba(118,130,255,.62) → rgba(92,190,216,.48)`, light top
  border, white label ≥ 6:1 contrast). Danger `#ff7a6e`.
- **Glass:** tab bar, desktop sidebar, mobile sticky header, sheets/modals, toast, auth card =
  translucent fill + `backdrop-filter: blur() saturate()` + hairline + top highlight. In-flow
  panels (Today calorie hero + training, Food totals, Weight trend, Workouts last-7-days) are
  translucent fills **without** backdrop-filter on phones (no blur re-raster while scrolling);
  desktop ambient panels get the blur. Tints are opaque enough to stay legible without blur.
- **Breathing light:** one element only. Fixed `.ambient` layer in `index.html` holding a single
  large, soft blue-violet radial light (`rgba(98,102,232,.44)` core fading to transparent, on
  `#09090c`) anchored behind the calorie hero (centre of the hero column on desktop; behind the
  card on sign-in via `data-view="auth"`). It breathes on a 14 s `ease-in-out` inhale / 14 s exhale
  (`alternate`): scale 0.97 → 1.04, opacity 0.78 → 1. No drift, no extra colours; the accent lives
  only in the hero. Transform + opacity only (`will-change`, `contain: strict`), plus a very faint
  static SVG grain (3.5%, overlay) against banding. In focus scenes / open sheets it fades out
  (0.45 s), is set `visibility: hidden` and its animation paused. `prefers-reduced-motion`: held
  still at its resting state.
- **Gradient text** (wordmark, hero number) uses `background-clip: text`, which only paints inside
  the element's box. Each is an `inline-block` with padding on every side and an equal negative
  margin, line-height ≥ 1.05, so glyph ink (the 7's left edge, the 8's right bowl, descenders)
  is never clipped while the layout box stays put.
- **Brand:** *anima* lowercase wordmark (Switzer 600, tight tracking, white→ice gradient) +
  two-orb mark (`scripts/logo.mjs`, `public/anima-mark.svg`).

## Auth (Google only)

Anima never stores passwords: sign-in is Convex Auth with the Google OIDC provider
(`convex/auth.ts`, `@auth/core/providers/google`). The sign-in screen is a single
**Continue with Google** button (`src/pages/Auth.tsx`).

- **Flow:** button → `signIn("google")` → `<site>/api/auth/signin/google` → accounts.google.com →
  `<CONVEX_SITE_URL>/api/auth/callback/google` → back to `SITE_URL/?code=…` → the client exchanges
  the code for a session. Frontend and Convex site are the same origin in production
  (`https://<deployment>.convex.site`).
- **First sign-in** creates the `users` row from Google's profile (name, lowercased email, picture)
  and a `profiles` row with the default settings. Accounts link by **verified email**: a Google
  account whose verified email matches an existing user with a verified email lands on that user.
- **Errors:** if the user comes back without a code (cancelled, Google's "Access blocked" page for an
  account that isn't a test user, a callback error) the screen says so in plain words; offline and
  unreachable cases too.
- **Google Cloud:** create an OAuth consent screen ("Anima", External, **Testing**) and a Web OAuth
  client. Authorized redirect URIs: `<CONVEX_SITE_URL>/api/auth/callback/google` for each deployment;
  JS origins: each deployment's `.convex.site` URL and `http://localhost:5173`.
- **Adding test users:** while the consent screen is in Testing, only listed test users (max 100) can
  sign in. Google Cloud console → APIs & Services → OAuth consent screen (Google Auth Platform →
  Audience) → Test users → **Add users** → their Google email.
- **Publishing later:** switch the app to *In production* on the same page. With only the basic
  `openid email profile` scopes no security review is needed, but Google requires an app home page
  URL, a **privacy policy URL** (and ideally terms) on an authorized domain you control, plus
  verification of that domain in Search Console, before the consent screen shows the app name/logo
  to everyone. Until then, users outside the test list see "Access blocked".

### Env vars (both deployments)

| Name | dev | prod |
| --- | --- | --- |
| `AUTH_GOOGLE_ID` | OAuth client id | same |
| `AUTH_GOOGLE_SECRET` | OAuth client secret (set in the dashboard, never committed) | same |
| `SITE_URL` | `http://localhost:5173` | `https://<deployment>.convex.site` |
| `JWT_PRIVATE_KEY`, `JWKS` | session signing keys (`scripts/set-auth-env.sh`) | same |

`npx convex env set [--prod] AUTH_GOOGLE_ID <id>`; set the secret in the dashboard
(Deployment → Settings → Environment Variables) or `npx convex env set [--prod] AUTH_GOOGLE_SECRET`
from a shell that doesn't log it. `npx convex env list [--prod] | cut -d= -f1` shows names only.
`scripts/set-auth-env.sh` (run by `deploy.sh`) refuses to continue if either Google var is missing.

### Test sessions (scripts only)

Scripts can't click through Google, so `convex/testing.ts` has an **internal** action,
`testing:createTestSession {email, name?}`, that creates (or reuses) a throwaway user and mints a
session. Internal = only callable with deploy credentials (`npx convex run [--prod] …`), never from
the app, and it only accepts the throwaway pattern `e2e|demo|live-check+<digits>@example.com`.
`scripts/test-session.mjs` wraps it (`createTestSession`, and `injectSession` to put the tokens into
a Playwright context's localStorage the way `ConvexAuthProvider` stores them).

## Routing / auth note

Convex Auth needs `/.well-known/openid-configuration`, `/.well-known/jwks.json` and
`/api/auth/*` (including the Google callback `/api/auth/callback/google`) at the site root, so the app uses the static-hosting component's
**app-owned root routing**: `convex/convex.config.ts` mounts the component with no
`httpPrefix`, and `convex/http.ts` calls `auth.addHttpRoutes(http)` first and then
`registerStaticRoutes(http, components.staticHosting)` (exact routes win over the
static catch-all; SPA fallback on). The service worker's navigation fallback
excludes `/api/` and `/.well-known/`.

## Local development

```bash
npm install
npx convex dev            # first run: log in / link the project; writes .env.local
npm run dev               # http://localhost:5173
```

Convex Auth on a fresh dev deployment needs its env vars once:

```bash
npx convex env set AUTH_GOOGLE_ID <client id>          # + AUTH_GOOGLE_SECRET (see Auth above)
./scripts/set-auth-env.sh http://localhost:5173      # JWT_PRIVATE_KEY, JWKS, SITE_URL
```

Google sign-in on localhost uses the dev deployment's callback
(`https://<dev-deployment>.convex.site/api/auth/callback/google`), which then returns to
`http://localhost:5173`. CLI login when the sandbox has lost it: `npx convex login --no-open
--login-flow poll`, then confirm the printed code at `auth.convex.dev/device`.

Checks:

```bash
npm run typecheck         # app + vite config + convex, zero errors
npm run build
npm run test:backend      # scripts/e2e-backend.mjs: checks Google sign-in returns an OAuth
                          # redirect, then mints test sessions for throwaway users on
                          # .env.local's deployment, exercises every feature and cross-user
                          # ownership, deletes them
BASE_URL=https://<deployment>.convex.site GOOGLE_CLIENT_ID=<oauth-client-id> node scripts/verify-live.mjs
                          # live UI check: Google-only sign-in screen, Continue with Google →
                          # accounts.google.com with the right client_id + redirect_uri, then
                          # (test session) quick add, template for today's weekday, Start →
                          # tick sets → Finish, weigh-in, sign out/in, delete account
```

## Deploy (production)

One command:

```bash
CONVEX_DEPLOY_KEY='prod:<deployment>|<secret>' ./deploy.sh
# or, with the CLI logged in and the project linked:
./deploy.sh
```

`deploy.sh` does:

1. Derives the prod deployment name (from the deploy key, or `convex function-spec --prod`)
   and `SITE_URL=https://<deployment>.convex.site`.
2. `scripts/set-auth-env.sh "$SITE_URL" [--prod]`: generates and sets `JWT_PRIVATE_KEY`
   and `JWKS` **only if missing** (keys never printed), sets `SITE_URL`, and stops if
   `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` are missing.
3. `npx convex deploy -y` (backend).
4. `npx @convex-dev/static-hosting deploy --skip-convex`: builds with the prod
   `VITE_CONVEX_URL` and uploads `dist/` atomically (previous version stays live on failure).

### Manual equivalent of `npx @convex-dev/auth`

```bash
node scripts/generate-jwt-keys.mjs --out /tmp/anima-keys     # writes JWT_PRIVATE_KEY + JWKS files
npx convex env set --prod JWT_PRIVATE_KEY -- "$(cat /tmp/anima-keys/JWT_PRIVATE_KEY)"
npx convex env set --prod JWKS -- "$(cat /tmp/anima-keys/JWKS)"
npx convex env set --prod SITE_URL https://<deployment>.convex.site
rm -rf /tmp/anima-keys
```

(With a deploy key in `CONVEX_DEPLOY_KEY`, drop `--prod`.) `node scripts/generate-jwt-keys.mjs`
without `--out` prints the two values for pasting into the dashboard instead.

Manual two-step deploy: `npx convex deploy -y` then
`npx @convex-dev/static-hosting upload --build --prod`.

### Housekeeping

- Remove throwaway test accounts: `npx convex run --prod admin:purgeTestAccounts '{"dryRun":true}'`
  then without `dryRun`. (Internal function: deploy credentials only.) Covers script users of any
  provider.
- `EMAIL=e2e+123@example.com node scripts/delete-test-user.mjs` deletes one throwaway account.
- Icons: `npm run icons` regenerates `public/icons/*`, `apple-touch-icon.png`, `favicon.svg`
  and `anima-mark.svg` from the hand-built mark in `scripts/logo.mjs` (maskable icons keep
  the mark at 52% of the canvas, inside the 80% safe zone).
- Source zip: `npm run zip` writes `../anima.zip` (`git archive`, every path under `anima/`).

Browser scripts use Playwright 1.49.1 (`scripts/browser.mjs`). In this sandbox the
Chromium build and its system libs live in the project's `work/.pw` and `work/.libs`:
`PLAYWRIGHT_BROWSERS_PATH=…/work/.pw LD_LIBRARY_PATH=<dirs under work/.libs>`. Behind an
authenticated `HTTPS_PROXY`, `browser.mjs` starts a local relay (Chromium won't send
proxy credentials for the Convex WebSocket); the relay serves loopback URLs directly
because Playwright always proxies localhost.

## Archive

Historical one-off import/backfill helpers (the Strong/SWT history import and derived-table
backfills) are kept in `archive/` for reference only; they are not built, typechecked, or
deployed. See `archive/README.md`.

## Installing on Android

Open the live URL in Chrome → menu → **Install app** (or "Add to Home screen").
It installs as **anima** and runs standalone with the near-black (#09090c) theme colour and safe-area insets.
