// End-to-end backend smoke test against a deployment (default: .env.local VITE_CONVEX_URL).
// Gets a session for a throwaway user (testing:createTestSession, deploy
// credentials via the Convex CLI), exercises every feature, then deletes it.
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
import { createTestSession, devUrl } from "./test-session.mjs";

const url = process.env.CONVEX_URL || devUrl();
const api = anyApi;
const c = new ConvexHttpClient(url);
const email = `e2e+${Date.now()}@example.com`;
const ok = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); console.log("✓", msg); };

// Only Google sign-in exists.
let noPassword = false;
try { await new ConvexHttpClient(url).action(api.auth.signIn, { provider: "password", params: { email, password: "x".repeat(12), flow: "signUp" } }); } catch { noPassword = true; }
ok(noPassword, "password sign-up is rejected");
const g = await new ConvexHttpClient(url).action(api.auth.signIn, { provider: "google", params: {} });
const gu = new URL(g.redirect);
ok(gu.pathname === "/api/auth/signin/google" && g.verifier, "google sign-in returns a redirect into the OAuth flow");

const r = createTestSession(url, email);
ok(r?.token, "test session minted for a throwaway user");
c.setAuth(r.token);
const me = await c.query(api.users.viewer, {});
ok(me?.email === email, "viewer is the new user");
const defaults = await c.query(api.profile.get, {});
ok(!defaults.isDefault && defaults.calorieGoal === 2200 && defaults.units === "imperial" &&
  defaults.trackProtein && !defaults.trackCarbs && !defaults.trackFat, "new user profile has the default settings");

// unauthenticated access is rejected
const anon = new ConvexHttpClient(url);
let rejected = false;
try { await anon.mutation(api.food.add, { date: "2026-10-06", meal: "lunch", name: "x", kcal: 1, source: "quick" }); } catch { rejected = true; }
ok(rejected, "anonymous writes rejected");

await c.mutation(api.profile.update, { calorieGoal: 2400, units: "imperial", subtractExercise: true });
ok((await c.query(api.profile.get, {})).calorieGoal === 2400, "profile saved");

const hits = await c.action(api.food.search, { q: "greek yogurt" });
ok(hits.length > 0 && hits[0].per100.kcal > 0, `OFF search works (${hits.length} hits, e.g. ${hits[0]?.name})`);
const h = hits[0];
const grams = 170;
const id = await c.mutation(api.food.add, {
  date: "2026-10-06", meal: "breakfast", name: h.name, brand: h.brand, grams,
  kcal: Math.round(h.per100.kcal * grams / 100), protein: h.per100.protein && h.per100.protein * grams / 100,
  per100: h.per100, source: "off", offCode: h.code,
});
await c.mutation(api.food.add, { date: "2026-10-06", meal: "lunch", name: "Chicken burrito bowl", kcal: 780, protein: 52, carbs: 80, fat: 24, source: "quick" });
let day = await c.query(api.food.byDate, { date: "2026-10-06" });
ok(day.length === 2, "two food entries logged");
await c.mutation(api.food.update, { id, grams: 200, kcal: 150 });
await c.mutation(api.food.remove, { id });
day = await c.query(api.food.byDate, { date: "2026-10-06" });
ok(day.length === 1, "edit + delete food works");
ok((await c.query(api.food.recent, {})).recent.length >= 1, "recent foods available");

await c.mutation(api.weight.log, { date: "2026-10-05", weightKg: 82.1 });
await c.mutation(api.weight.log, { date: "2026-10-06", weightKg: 81.6 });
await c.mutation(api.weight.log, { date: "2026-10-06", weightKg: 81.5 });
const ws = await c.query(api.weight.between, { from: "2026-09-01", to: "2026-10-31" });
ok(ws.length === 2 && ws[1].weightKg === 81.5, "weights logged, same-day upsert");

await c.mutation(api.workouts.save, {
  date: "2026-10-06", title: "Push day",
  exercises: [
    { name: "Bench Press", kind: "strength", sets: [{ reps: 5, weightKg: 80 }, { reps: 8, weightKg: 70 }] },
    { name: "Treadmill run", kind: "cardio", durationMin: 20, distanceKm: 3.2, kcal: 250 },
  ],
});
const wd = await c.query(api.workouts.byDate, { date: "2026-10-06" });
ok(wd.length === 1 && wd[0].burned === 250, "workout logged with burned kcal");
const names = await c.query(api.workouts.exerciseNames, {});
ok(names.some((n) => n.name === "Bench Press"), "exercise autocomplete names");
const prog = await c.query(api.workouts.progress, { name: "bench press" });
ok(prog[0].e1rmKg === 93.3, `e1RM computed (${prog[0].e1rmKg} kg)`);

// ── optional macros ──
let prof = await c.query(api.profile.get, {});
ok(prof.trackProtein === true && prof.trackCarbs === false && prof.trackFat === false, "macro defaults: protein on, carbs/fat off");
await c.mutation(api.profile.update, { trackCarbs: true, trackProtein: false });
prof = await c.query(api.profile.get, {});
ok(prof.trackCarbs === true && prof.trackProtein === false && prof.trackFat === false, "macro toggles saved individually");
await c.mutation(api.profile.update, { trackCarbs: false, trackProtein: true });
// Unnamed quick add, no macros
const qid = await c.mutation(api.food.add, { date: "2026-10-06", meal: "dinner", kcal: 450, source: "quick" });
day = await c.query(api.food.byDate, { date: "2026-10-06" });
const q = day.find((e) => e._id === qid);
ok(q && q.name === "" && q.kcal === 450 && q.carbs === undefined, "unnamed quick add (kcal only) saved");
// Hidden macros stay untouched when editing (undefined), null clears
const burrito = day.find((e) => e.name === "Chicken burrito bowl");
await c.mutation(api.food.update, { id: burrito._id, kcal: 800, protein: 55 });
let b2 = (await c.query(api.food.byDate, { date: "2026-10-06" })).find((e) => e._id === burrito._id);
ok(b2.kcal === 800 && b2.protein === 55 && b2.carbs === 80 && b2.fat === 24, "editing kcal/protein keeps hidden carbs/fat in DB");
await c.mutation(api.food.update, { id: qid, protein: 30 });
await c.mutation(api.food.update, { id: qid, protein: null });
b2 = (await c.query(api.food.byDate, { date: "2026-10-06" })).find((e) => e._id === qid);
ok(b2.protein === undefined, "null clears a macro");
ok(!(await c.query(api.food.recent, {})).recent.some((r) => r.name === ""), "unnamed quick adds excluded from recent foods");
let threw = false;
try { await c.mutation(api.food.add, { date: "2026-10-06", meal: "lunch", name: "  ", kcal: 100, source: "off" }); } catch { threw = true; }
ok(threw, "search-sourced entries still require a name");

// ── workout templates + weekly plan ──
const wdIdx = (d) => { const [y, m, dd] = d.split("-").map(Number); return (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7; };
const D = "2026-10-08"; // a Thursday
ok(wdIdx(D) === 3, "weekday index is Monday-first");
const pushId = await c.mutation(api.templates.save, {
  name: "Push",
  exercises: [
    { name: "Bench Press", kind: "strength", targetSets: 3, targetReps: 5 },
    { name: "Overhead Press", kind: "strength", targetSets: 3, targetReps: 8, targetWeightKg: 40 },
    { name: "Treadmill run", kind: "cardio", targetDurationMin: 15 },
  ],
  days: [0, 3],
});
const legsId = await c.mutation(api.templates.save, { name: "Legs", exercises: [{ name: "Back Squat", kind: "strength", targetSets: 3, targetReps: 5, targetWeightKg: 100 }], days: [1] });
let plan = await c.query(api.templates.plan, {});
ok(plan.length === 7 && plan[0] === pushId && plan[3] === pushId && plan[1] === legsId && plan[6] === null, "templates assigned to weekdays (one template on several days)");
await c.mutation(api.templates.setDay, { day: 0, templateId: legsId });
await c.mutation(api.templates.setDay, { day: 2, templateId: null });
plan = await c.query(api.templates.plan, {});
ok(plan[0] === legsId && plan[3] === pushId, "setDay reassigns a single day");
ok((await c.query(api.templates.list, {})).length === 2, "templates listed");
let fd = await c.query(api.templates.forDate, { date: D });
ok(fd.template?._id === pushId && fd.session === null, "forDate returns today's planned template");
const sid = await c.mutation(api.templates.start, { templateId: pushId, date: D });
ok((await c.mutation(api.templates.start, { templateId: pushId, date: D })) === sid, "start is idempotent per day");
let s = await c.query(api.workouts.get, { id: sid });
ok(s.status === "active" && s.templateId === pushId && s.exercises.length === 3, "session created from template");
ok(s.exercises[0].sets.length === 3 && s.exercises[0].sets[0].weightKg === 80 && s.exercises[0].sets[0].reps === 5, "bench prefilled: target reps, last time's weight (80 kg)");
ok(s.exercises[1].sets[0].weightKg === 40 && s.exercises[0].sets.every((x) => x.done === false), "OHP prefilled from target weight, sets unconfirmed");
const lp = await c.query(api.workouts.lastPerformance, { names: ["Bench Press"], excludeId: sid });
ok(lp["bench press"]?.sets.length === 2 && lp["bench press"].sets[0].weightKg === 80, "lastPerformance returns previous session's sets");
// Confirm 2 bench sets + OHP all, skip cardio, then finish
const ex = s.exercises.map((e, i) => i === 0 ? { ...e, sets: e.sets.map((x, j) => ({ ...x, done: j < 2 })) }
  : i === 1 ? { ...e, sets: e.sets.map((x) => ({ ...x, done: true })) } : e);
await c.mutation(api.workouts.save, { id: sid, date: D, title: s.title, exercises: ex, status: "active" });
ok((await c.query(api.workouts.get, { id: sid })).exercises[0].sets.filter((x) => x.done).length === 2, "autosave keeps progress while active");
await c.mutation(api.workouts.save, { id: sid, date: D, title: s.title, exercises: ex, status: "done" });
s = await c.query(api.workouts.get, { id: sid });
ok(s.status === "done" && s.exercises.length === 2 && s.exercises[0].sets.length === 2 && s.templateId === pushId, "finish drops unconfirmed sets and skipped cardio");
fd = await c.query(api.templates.forDate, { date: D });
ok(fd.session?._id === sid, "forDate links the started session");

// ── Analytics + weight-picker prefs ──
const T0 = "2026-10-07";
let av = await c.query(api.analytics.available, { today: T0 });
ok(av.training === false && av.weight === false, `analytics hidden with little data (${JSON.stringify(av)})`);
let sum = await c.query(api.analytics.summary, { today: T0 });
ok(sum.training === null && sum.strength === null && sum.nutrition === null, "summary sections null below thresholds");
// sessionStats sync: active session not counted, finished one counted
const active = await c.mutation(api.templates.start, { templateId: pushId, date: "2026-10-05" });
for (const [i, d] of ["2026-09-21", "2026-09-28", "2026-10-01", "2026-10-04"].entries())
  await c.mutation(api.workouts.save, { date: d, title: "Push", exercises: [{ name: "Bench Press", kind: "strength", sets: [{ reps: 5, weightKg: 80 + 2.5 * (i + 1) }, { reps: 5, weightKg: 80 }] }, { name: "Lateral Raise (Cable)", kind: "strength", sets: [{ reps: 12, weightKg: 10 }] }] });
for (let i = 0; i < 9; i++) await c.mutation(api.weight.log, { date: `2026-09-${String(10 + i * 2).padStart(2, "0")}`, weightKg: 83 - i * 0.2 });
for (let i = 1; i <= 6; i++) await c.mutation(api.food.add, { date: `2026-10-0${i}`, meal: "lunch", kcal: 2100 + i * 20, protein: 150, source: "quick" });
av = await c.query(api.analytics.available, { today: T0 });
ok(av.any && av.training && av.weight && av.nutrition, `analytics available once thresholds met (${JSON.stringify(av)})`);
sum = await c.query(api.analytics.summary, { today: T0 });
ok(sum.training.total === 6, `active session excluded from stats (${sum.training.total} finished)`);
const bench = sum.strength.lifts.find((l) => l.name === "Bench Press");
ok(bench && bench.sessions === 6 && bench.best.w === 90, `e1RM lift summary (best ${bench?.best.w}×${bench?.best.r})`);
ok(sum.strength.recentPRs.some((p) => p.name === "Bench Press" && p.date === "2026-10-04") && !sum.strength.recentPRs.some((p) => p.date === "2026-10-01"), "recent PR detected (needs 3 earlier sessions)");
ok(sum.training.muscles.groups.some((g) => g.group === "Shoulders") && sum.training.muscles.groups.some((g) => g.group === "Chest"), "muscle groups mapped from names");
ok(sum.nutrition.days >= 5 && sum.nutrition.avgKcal > 2000 && sum.nutrition.protein?.avg >= 140, `nutrition averages (${sum.nutrition.days} days, ${sum.nutrition.avgKcal} kcal)`);
ok(sum.weights.length >= 11, "weights series returned");
await c.mutation(api.workouts.remove, { id: active });
// Picker: exact lb value survives the kg round-trip
const lbKg = 132.5 * 0.45359237;
const pid = await c.mutation(api.workouts.save, { date: "2026-10-02", title: "Picker", exercises: [{ name: "Incline Curl (Dumbbell)", kind: "strength", sets: [{ reps: 10, weightKg: lbKg }, { reps: 10, weightKg: 61.25 }] }] });
const pw = await c.query(api.workouts.get, { id: pid });
ok(Math.round((pw.exercises[0].sets[0].weightKg / 0.45359237) * 100) / 100 === 132.5 && pw.exercises[0].sets[1].weightKg === 61.25, "132.5 lb and 61.25 kg stored exactly");
await c.mutation(api.exercisePrefs.setUnit, { name: "Incline Curl (Dumbbell)", unit: "kg" });
await c.mutation(api.exercisePrefs.setUnit, { name: "bench press", unit: "lb" });
await c.mutation(api.exercisePrefs.setUnit, { name: "Bench Press", unit: "kg" });
let prefs = await c.query(api.exercisePrefs.list, {});
ok(prefs["incline curl (dumbbell)"] === "kg" && prefs["bench press"] === "kg" && Object.keys(prefs).length === 2, "per-exercise picker unit saved (case-insensitive upsert)");
// Ownership: another user can't touch these
const r2 = createTestSession(url, `e2e+${Date.now() + 1}@example.com`);
const other = new ConvexHttpClient(url); other.setAuth(r2.token);
let denied = 0;
for (const fn of [
  () => other.mutation(api.templates.start, { templateId: pushId, date: D }),
  () => other.mutation(api.templates.remove, { id: pushId }),
  () => other.mutation(api.templates.setDay, { day: 0, templateId: pushId }),
  () => other.mutation(api.templates.save, { id: pushId, name: "x", exercises: [] }),
]) { try { await fn(); } catch { denied++; } }
ok(denied === 4, "other users can't start/edit/delete/assign someone else's template");
ok(Object.keys(await other.query(api.exercisePrefs.list, {})).length === 0 && (await other.query(api.analytics.summary, { today: T0 })).training === null, "analytics + picker prefs are private");
ok((await other.query(api.templates.list, {})).length === 0 && (await other.query(api.templates.forDate, { date: D })).template === null, "templates are private");
await other.mutation(api.users.deleteAccount, {});
// Delete template clears it from the plan
await c.mutation(api.templates.remove, { id: legsId });
plan = await c.query(api.templates.plan, {});
ok(!plan.includes(legsId), "deleting a template clears its days");

if (!process.env.KEEP) {
  await c.mutation(api.users.deleteAccount, {});
  ok((await c.query(api.users.viewer, {})) === null, "test account deleted");
}
console.log("ALL GOOD");
