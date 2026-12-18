// ARCHIVED — not part of the app. Formerly scripts/import-history.mjs; kept
// for reference only. The importData Convex functions are no longer deployed,
// so this script will not run as-is; see archive/README.md.
//
// One-off history import: weigh-ins (SWT "Date,Weight" CSV, lb) and Strong
// workout export (semicolon CSV, kg converted from lb) into one user's account.
// Parses + reshapes here, then sends batches to the internal mutation
// importData:importBatch via the Convex CLI (deploy credentials). Re-running is
// safe: existing weigh-in days and already-imported sessions are skipped.
//
//   node archive/import-history.mjs --email you@example.com --weights SWT.csv --strong strong.csv [--prod] [--dry-run]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const has = (k) => args.includes(k);
const PROD = has("--prod");
const DRY = has("--dry-run");
const email = opt("--email");
const TZ = opt("--tz") ?? "America/Chicago";
if (!email) throw new Error("--email required");

const LB_KG = 0.45359237;
const round1 = (n) => Math.round(n * 10) / 10;
/** lb (0.1 precision) → kg exactly as the app stores it. */
const lbToKg = (lb) => lb * LB_KG;

function run(fn, payload) {
  const out = execFileSync("npx", ["convex", "run", ...(PROD ? ["--prod"] : []), fn, JSON.stringify(payload)], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20,
  });
  const i = out.search(/[[{]|null/);
  return JSON.parse(out.slice(i));
}

/** Epoch ms for a local wall time "YYYY-MM-DD HH:MM:SS" in TZ. */
function zonedToEpoch(s) {
  const [d, t] = s.split(" ");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi, se] = (t ?? "00:00:00").split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi, se);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const offsetAt = (ms) => {
    const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms;
  };
  let ms = guess - offsetAt(guess);
  ms = guess - offsetAt(ms); // settle across a DST edge
  return ms;
}

/** Minimal CSV parser (quotes, custom delimiter). */
function parseCsv(text, delim) {
  const rows = [];
  let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const report = { weightsParsed: 0, weightsBad: [], setRows: 0, skipped: {}, workouts: 0, sets: 0, tags: {} };
const skip = (why) => { report.skipped[why] = (report.skipped[why] ?? 0) + 1; };

// ---- weigh-ins
const weights = [];
if (opt("--weights")) {
  const seen = new Set();
  for (const r of parseCsv(readFileSync(opt("--weights"), "utf8"), ",")) {
    const lb = Number(r.Weight);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.Date) || !Number.isFinite(lb) || lb <= 0) { report.weightsBad.push(r); continue; }
    if (seen.has(r.Date)) { report.weightsBad.push({ ...r, why: "duplicate date in file" }); continue; }
    seen.add(r.Date);
    weights.push({ date: r.Date, weightKg: lbToKg(round1(lb)) });
  }
  report.weightsParsed = weights.length;
}

// ---- Strong sessions
const workouts = [];
if (opt("--strong")) {
  const rows = parseCsv(readFileSync(opt("--strong"), "utf8"), ";");
  const TAG = { W: "warmup", D: "drop", F: "failure" };
  const byWorkout = new Map();
  for (const r of rows) {
    report.setRows++;
    const key = `${r.Date}|${r["Workout Name"]}`;
    let w = byWorkout.get(key);
    if (!w) {
      const startedAt = zonedToEpoch(r.Date);
      w = { externalId: `strong:${r.Date}`, date: r.Date.slice(0, 10), startedAt, durationSec: Math.round(Number(r["Duration (sec)"]) || 0),
        title: r["Workout Name"].trim() || "Workout", notes: [], exMap: new Map(), workoutNotes: r["Workout Notes"].trim() };
      byWorkout.set(key, w);
    }
    const name = r["Exercise Name"].trim();
    const order = r["Set Order"].trim();
    if (order === "Rest Timer") { skip("rest timer row"); continue; }
    if (order === "Note") { if (r.Notes.trim()) w.notes.push(`${name}: ${r.Notes.trim()}`); continue; }
    if (r.Notes.trim()) w.notes.push(`${name}: ${r.Notes.trim()}`);
    const kg = Number(r["Weight (kg)"] || 0);
    const reps = Number(r.Reps || 0);
    const distM = Number(r["Distance (meters)"] || 0);
    const secs = Number(r.Seconds || 0);
    const k = name.toLowerCase();
    let ex = w.exMap.get(k);
    const cardio = !reps && (distM > 0 || secs > 0) && !kg;
    if (!ex) { ex = { name, kind: cardio ? "cardio" : "strength", sets: [] }; w.exMap.set(k, ex); }
    if (cardio) {
      ex.kind = "cardio";
      if (secs) ex.durationMin = round1((ex.durationMin ?? 0) + secs / 60);
      if (distM) ex.distanceKm = Math.round(((ex.distanceKm ?? 0) + distM / 1000) * 1000) / 1000;
      report.sets++;
      continue;
    }
    if (!(reps > 0)) { skip("strength set with 0/blank reps (never performed)"); continue; }
    const lb = round1(kg / LB_KG);
    const set = { reps: Math.round(reps), weightKg: lbToKg(lb) };
    if (TAG[order]) { set.tag = TAG[order]; report.tags[TAG[order]] = (report.tags[TAG[order]] ?? 0) + 1; }
    else if (!/^\d+$/.test(order)) skip(`unknown set order "${order}" (kept as normal set)`);
    ex.sets.push(set);
    report.sets++;
  }
  for (const w of byWorkout.values()) {
    const exercises = [...w.exMap.values()].filter((e) => e.kind === "cardio" || e.sets.length).map((e) => (e.kind === "cardio" ? { name: e.name, kind: e.kind, durationMin: e.durationMin, distanceKm: e.distanceKm } : e));
    if (!exercises.length) { skip("session with no performed sets"); continue; }
    const notes = [...(w.workoutNotes ? [w.workoutNotes] : []), ...new Set(w.notes)].join("\n");
    workouts.push({ externalId: w.externalId, date: w.date, startedAt: w.startedAt, durationSec: w.durationSec, title: w.title, ...(notes ? { notes } : {}), exercises });
  }
  report.workouts = workouts.length;
}

console.log(JSON.stringify(report, null, 2));
if (DRY) process.exit(0);

const user = run("importData:findUser", { email });
if (!user) throw new Error(`No user ${email} on ${PROD ? "prod" : "dev"} (sign in once first)`);
const total = { weightsInserted: 0, weightsSkipped: [], workoutsInserted: 0, workoutsSkipped: [] };
const add = (r) => { total.weightsInserted += r.weightsInserted; total.workoutsInserted += r.workoutsInserted; total.weightsSkipped.push(...r.weightsSkipped); total.workoutsSkipped.push(...r.workoutsSkipped); };
for (let i = 0; i < weights.length; i += 100) add(run("importData:importBatch", { userId: user.userId, weights: weights.slice(i, i + 100) }));
for (let i = 0; i < workouts.length; i += 15) {
  add(run("importData:importBatch", { userId: user.userId, workouts: workouts.slice(i, i + 15) }));
  process.stderr.write(`sessions ${Math.min(i + 15, workouts.length)}/${workouts.length}\r`);
}
console.log(JSON.stringify({ ...total, weightsSkipped: total.weightsSkipped.length ? total.weightsSkipped : 0, workoutsSkipped: total.workoutsSkipped.length ? total.workoutsSkipped : 0 }, null, 2));
console.log(JSON.stringify(run("importData:counts", { userId: user.userId }), null, 2));
