// UI smoke test against a live deployment. Checks the sign-in screen is
// Google-only and that "Continue with Google" goes to accounts.google.com with
// the expected client_id + redirect_uri; then opens the app with a test
// session for a throwaway account (scripts/test-session.mjs), quick-adds food,
// creates a template for today's weekday, starts it from Today, confirms sets,
// finishes, logs a weigh-in, checks the data survives sign-out/in, then deletes
// the account from Settings.
//
//   BASE_URL=https://<deployment>.convex.site GOOGLE_CLIENT_ID=… node scripts/verify-live.mjs
import { launch } from "./browser.mjs";
import { appendFileSync } from "node:fs";
import { createTestSession, injectSession } from "./test-session.mjs";

const BASE = process.env.BASE_URL;
if (!BASE) throw new Error("Set BASE_URL");
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
if (!CLIENT_ID) throw new Error("Set GOOGLE_CLIENT_ID");
const TZ = "America/Chicago";
const email = `live-check+${Date.now()}@example.com`;
const CONVEX_URL = process.env.CONVEX_URL || BASE.replace(/\.convex\.site\/?$/, ".convex.cloud");
const step = (m) => console.log("✓", m);
// Record the throwaway account so it can be purged if the run dies midway.
appendFileSync(process.env.ACCOUNT_LOG || "test-accounts.log", `${new Date().toISOString()} ${email}\n`);
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date()); // "Tue"

const browser = await launch(new URL(BASE).hostname);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: TZ });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const tab = (name) => page.locator(".tabbar").getByRole("button", { name });
let deleted = false;
try {
  await page.goto(BASE);
  const gbtn = page.getByRole("button", { name: "Continue with Google" });
  await gbtn.waitFor({ timeout: 30000 });
  const inputs = await page.locator("input").count();
  const buttons = await page.locator("main button").count();
  if (inputs !== 0 || buttons !== 1) throw new Error(`sign-in screen has ${inputs} inputs, ${buttons} buttons`);
  step("sign-in screen: only the Continue with Google button, no inputs");
  const theme = await page.locator('meta[name="theme-color"]').getAttribute("content");
  if (theme !== "#09090c") throw new Error(`theme-color is ${theme}`);
  if ((await page.title()) !== "anima") throw new Error(`title is ${await page.title()}`);
  if (!(await page.locator(".auth-brand .brand-word", { hasText: "anima" }).count())) throw new Error("anima wordmark missing");
  if ((await page.evaluate(() => document.documentElement.dataset.scene)) !== "ambient") throw new Error("sign-in should be the ambient scene");
  const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  if (!/Switzer/.test(font)) throw new Error(`body font is ${font}`);
  step(`dark theme-color ${theme}, font ${font.split(",")[0]}`);
  // Continue with Google → accounts.google.com with our client + callback.
  const googleReq = page.waitForRequest((r) => r.url().startsWith("https://accounts.google.com/"), { timeout: 30000 });
  await gbtn.click();
  const gu = new URL((await googleReq).url());
  const cid = gu.searchParams.get("client_id");
  const redir = gu.searchParams.get("redirect_uri");
  const wantRedir = `${new URL(BASE).origin}/api/auth/callback/google`;
  if (cid !== CLIENT_ID) throw new Error(`client_id is ${cid}`);
  if (redir !== wantRedir) throw new Error(`redirect_uri is ${redir}`);
  step(`Google redirect: ${gu.origin}${gu.pathname} client_id ✓ redirect_uri ${redir}`);

  // Signed-in flow with a test session (Google itself can't be scripted here).
  await injectSession(ctx, CONVEX_URL, createTestSession(CONVEX_URL, email, "Tester"));
  await page.goto(BASE);
  await page.locator("section[aria-label='Calorie budget']").waitFor({ timeout: 30000 });
  step("test session: landed on Today");
  const macroRows = await page.locator(".macro-row .name").allTextContents();
  if (macroRows.join(",") !== "Protein") throw new Error(`default macros shown: ${macroRows}`);
  step("default macros: protein only (carbs/fat hidden)");

  // Quick add: kcal only, then kcal + protein
  await page.getByRole("button", { name: "Log food" }).click();
  const kcal = page.getByRole("dialog").getByRole("textbox", { name: "Calories" });
  await kcal.fill("450");
  await kcal.press("Enter");
  await page.locator(".row-item", { hasText: "Quick add" }).first().waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Log food" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Calories" }).fill("620");
  await page.getByRole("dialog").getByLabel("Label (optional)").fill("Burrito bowl");
  await page.getByRole("dialog").getByLabel("Protein (optional)").fill("40");
  await page.getByRole("dialog").getByRole("button", { name: /^Add 620 kcal/ }).click();
  await page.locator(".row-item", { hasText: "Burrito bowl" }).first().waitFor({ timeout: 15000 });
  const eaten = await page.locator(".cal-block .stats .v").first().textContent();
  if (eaten !== "1,070") throw new Error(`eaten shows ${eaten}`);
  step(`quick-added 450 (unnamed) + 620 'Burrito bowl'; Today eaten = ${eaten}`);

  // Template for today's weekday
  await tab("Workouts").click();
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Template name").fill("Live Push");
  await page.getByRole("dialog").getByRole("button", { name: weekday, exact: true }).click();
  const names = page.getByRole("dialog").getByLabel("Exercise name");
  await names.nth(0).fill("Bench Press");
  const targets = page.getByRole("dialog").locator(".tpl-targets input");
  await targets.nth(0).fill("2");
  await targets.nth(1).fill("5");
  // Target weight through the ruler picker: open, tap the number, type an exact value.
  await page.getByRole("button", { name: /^Bench Press target: not set/ }).click();
  await page.locator(".wpick-num").click();
  await page.getByRole("textbox", { name: "Bench Press target weight in lb" }).fill("135");
  await page.keyboard.press("Enter");
  await page.locator(".wpick").getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save template" }).click();
  await page.locator("section[aria-label='Templates'] .row-item", { hasText: "Live Push" }).waitFor({ timeout: 15000 });
  step(`created template 'Live Push' on ${weekday}`);

  // Start from Today, confirm sets, finish
  await tab("Today").click();
  await page.locator(".row-item", { hasText: "Live Push" }).getByRole("button", { name: "Start" }).click();
  await page.getByRole("button", { name: /^Finish/ }).waitFor({ timeout: 20000 });
  const w0 = await page.getByRole("button", { name: /^Bench Press set 1: / }).getAttribute("aria-label");
  if (!w0.startsWith("Bench Press set 1: 135 lb")) throw new Error(`prefilled weight ${w0}`);
  // Picker in the session: keyboard step 135 → 140 then back, live dual readout.
  await page.getByRole("button", { name: /^Bench Press set 2: / }).click();
  const sl = page.getByRole("slider", { name: "Bench Press set 2 weight" });
  await sl.focus();
  await page.keyboard.press("ArrowRight");
  const vt = await sl.getAttribute("aria-valuetext");
  if (!vt.startsWith("140 pounds")) throw new Error(`picker step ${vt}`);
  await page.keyboard.press("ArrowLeft");
  await page.locator(".wpick").getByRole("button", { name: "Done" }).click();
  if ((await page.locator(".tabbar").getByRole("button", { name: "Analytics" }).count()) !== 0) throw new Error("Analytics tab shown without data");
  await page.getByRole("button", { name: "Confirm Bench Press set 1" }).click();
  await page.getByRole("button", { name: "Confirm Bench Press set 2" }).click();
  await page.getByRole("button", { name: "Finish · 2/2 sets" }).click();
  await page.locator(".row-item", { hasText: "Done · 2 sets" }).waitFor({ timeout: 15000 });
  step("started template from Today (prefilled 2×5 @ 135 via picker), picker steps 135→140→135, confirmed both sets, finished; Analytics tab hidden for a near-empty account");

  // Weight
  await tab("Weight").click();
  await page.getByLabel("Weight in lb").fill("181.4");
  await page.getByRole("button", { name: "Save weight" }).click();
  await page.locator(".row-item", { hasText: "181.4" }).first().waitFor({ timeout: 15000 });
  step("logged a weigh-in");

  // Sign out and back in (sessions + sync)
  await tab("Settings").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await gbtn.waitFor({ timeout: 20000 });
  step("signed out → Google sign-in screen");
  const again = createTestSession(CONVEX_URL, email, "Tester"); // same user, new session
  await page.evaluate(([ns, t, rt]) => {
    localStorage.setItem(`__convexAuthJWT_${ns}`, t);
    localStorage.setItem(`__convexAuthRefreshToken_${ns}`, rt);
  }, [CONVEX_URL.replace(/[^a-zA-Z0-9]/g, ""), again.token, again.refreshToken]);
  await page.reload();
  await page.locator(".tabbar").waitFor({ timeout: 30000 });
  await tab("Today").click();
  await page.locator(".row-item", { hasText: "Burrito bowl" }).first().waitFor({ timeout: 30000 });
  await page.locator(".row-item", { hasText: "Done · 2 sets" }).waitFor({ timeout: 15000 });
  step("signed out and back in; food + workout persisted");

  await tab("Settings").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete forever" }).click();
  await gbtn.waitFor({ timeout: 20000 });
  deleted = true;
  step("deleted the test account from Settings (back on the Google sign-in screen)");
  const { ConvexHttpClient } = await import("convex/browser");
  const { anyApi } = await import("convex/server");
  const stale = new ConvexHttpClient(CONVEX_URL); stale.setAuth(again.token);
  let gone = false;
  try { gone = (await stale.query(anyApi.users.viewer, {})) === null; } catch { gone = true; }
  if (!gone) throw new Error("deleted account's old session still resolves to a user");
  step("the deleted account's old session no longer resolves to a user");
  if (errors.length) console.log("page errors:", errors);
  console.log("LIVE CHECK PASSED");
} catch (e) {
  console.error("FAILED:", e.message, deleted ? "" : `(test account ${email} may still exist)`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
