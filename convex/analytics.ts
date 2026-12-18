import { query, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "./_generated/dataModel";

/**
 * Analytics. Reads are bounded and index-only:
 *  - weights: the user's weigh-ins (tiny rows, ≤ 3000)
 *  - sessionStats: one compact derived row per finished session (≤ 2000)
 *  - exerciseNames: display names (≤ 1000 tiny rows)
 *  - foodEntries: last 112 days only (≤ 2500)
 * and returns aggregates, not raw sessions. `today` is the client's local date
 * (stable all day, so the cached result is reused until data changes).
 *
 * Visibility thresholds live here (T) so the page and the nav agree.
 */
export const T = {
  weightMin: 7, // weigh-ins …
  weightSpanDays: 14, // … spanning at least two weeks
  sessionsMin: 4, // finished sessions for any training insight
  weekdayMin: 8, // sessions before showing the weekday distribution
  volumeActiveWeeks: 3, // weeks with a session inside the 12-week window
  muscleSessions: 3, // sessions inside the muscle-group window
  liftSessions: 4, // sessions of one lift before it gets an e1RM trend
  prHistory: 3, // earlier sessions of a lift before a new best counts as a PR
  foodDayKcal: 800, // a day with less logged is treated as incomplete
  foodDaysMin: 5, // complete days in the last 28 for nutrition insights
  balanceFoodDays: 14, // complete days in the last 28 for the maintenance estimate
  balanceWeighIns: 6, // weigh-ins in those 28 days (spanning ≥ 14 days)
  corrWeeks: 8, // weeks with ≥ 4 complete food days and ≥ 2 weigh-ins
} as const;

const DAY = 86400000;
const toMs = (s: string) => Date.parse(s + "T00:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(toMs(s) + n * DAY);
const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
const monday = (s: string) => addDays(s, -((new Date(toMs(s)).getUTCDay() + 6) % 7));

/** Time-aware exponential trend (same as the Weight page). */
function trend(points: { date: string; v: number }[], alpha = 0.1) {
  const out: { date: string; v: number }[] = [];
  let t = points[0]?.v ?? 0;
  let prev = points[0] ? toMs(points[0].date) : 0;
  for (const p of points) {
    const days = Math.max(1, (toMs(p.date) - prev) / DAY);
    t += (1 - Math.pow(1 - alpha, days)) * (p.v - t);
    prev = toMs(p.date);
    out.push({ date: p.date, v: t });
  }
  return out;
}
const trendAt = (tr: { date: string; v: number }[], date: string) => {
  let r: number | undefined;
  for (const p of tr) {
    if (p.date > date) break;
    r = p.v;
  }
  return r;
};

/** Coarse muscle group from an exercise name (order matters). */
export function muscleGroup(name: string): string {
  const n = name.toLowerCase();
  const has = (...w: string[]) => w.some((x) => n.includes(x));
  if (has("rear delt", "reverse fly", "face pull")) return "Shoulders";
  if (has("wrist", "finger", "forearm", "reverse plate curl", "grip")) return "Forearms";
  if (has("romanian", "rdl", "squat", "sqaut", "leg ", "leg-", "lunge", "hip ", "calf", "tibia", "glute", "hamstring", "quad", "step up", "hack"))
    return "Legs";
  if (has("deadlift")) return "Back";
  if (has("curl")) return "Biceps";
  if (has("tricep", "skull", "pushdown", "close grip")) return "Triceps";
  if (has("bench", "chest", "fly", "flye", "pec", "dip", "push up", "push-up", "pushup")) return "Chest";
  if (has("row", "pulldown", "pull down", "pullover", "pull up", "pull-up", "pullup", "chin", "lat ", "shrug")) return "Back";
  if (has("press", "lateral", "raise", "delt", "shoulder", "arnold")) return "Shoulders";
  if (has("crunch", "plank", "ab ", "abs", "sit up", "sit-up", "core", "leg raise", "russian")) return "Core";
  return "Other";
}

async function load(ctx: QueryCtx, userId: Doc<"users">["_id"], today: string, foodDays: number) {
  const db = ctx.db;
  const [weights, sessions, food] = await Promise.all([
    db.query("weights").withIndex("by_user_date", (q) => q.eq("userId", userId)).take(3000),
    db.query("sessionStats").withIndex("by_user_date", (q) => q.eq("userId", userId)).take(2000),
    db
      .query("foodEntries")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", addDays(today, -foodDays)).lt("date", today))
      .take(2500),
  ]);
  return { weights, sessions, food };
}

function foodDaysOf(food: Doc<"foodEntries">[]) {
  const m = new Map<string, { kcal: number; protein: number; hasProtein: boolean }>();
  for (const f of food) {
    const d = m.get(f.date) ?? { kcal: 0, protein: 0, hasProtein: false };
    d.kcal += f.kcal;
    if (f.protein !== undefined) {
      d.protein += f.protein;
      d.hasProtein = true;
    }
    m.set(f.date, d);
  }
  return m;
}

/** Which analytics sections have enough data (drives the nav tab). Tiny reads. */
export const available = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return { any: false, weight: false, training: false, nutrition: false };
    const newest = await ctx.db.query("weights").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").take(T.weightMin);
    const oldest = await ctx.db.query("weights").withIndex("by_user_date", (q) => q.eq("userId", userId)).first();
    const weight = newest.length >= T.weightMin && !!oldest && daysBetween(oldest.date, newest[0].date) >= T.weightSpanDays;
    const training = (await ctx.db.query("sessionStats").withIndex("by_user_date", (q) => q.eq("userId", userId)).take(T.sessionsMin)).length >= T.sessionsMin;
    const food = await ctx.db
      .query("foodEntries")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", addDays(today, -28)).lt("date", today))
      .take(300);
    const nutrition = [...foodDaysOf(food).values()].filter((d) => d.kcal >= T.foodDayKcal).length >= T.foodDaysMin;
    return { any: weight || training || nutrition, weight, training, nutrition };
  },
});

export const summary = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await compute(ctx, userId, today);
  },
});

async function compute(ctx: QueryCtx, userId: Id<"users">, today: string) {
    const profile = await ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
    const { weights, sessions, food } = await load(ctx, userId, today, 112);
    const names = new Map(
      (await ctx.db.query("exerciseNames").withIndex("by_user_key", (q) => q.eq("userId", userId)).take(1000)).map((n) => [n.key, n.name]),
    );
    const nameOf = (k: string) => names.get(k) ?? k.replace(/\b\w/g, (c) => c.toUpperCase());

    // ── Training ──
    let training = null;
    if (sessions.length >= T.sessionsMin) {
      const first = sessions[0].date;
      const last = sessions[sessions.length - 1].date;
      // Anchor windows to today while training is current; otherwise to the last session (labelled).
      const current = daysBetween(last, today) <= 28;
      const anchor = current ? today : last;
      const anchorWeek = monday(anchor);
      const weekStarts = Array.from({ length: 12 }, (_, i) => addDays(anchorWeek, -7 * (11 - i)));
      const byWeek = new Map(weekStarts.map((w) => [w, { week: w, sessions: 0, sets: 0, volumeKg: 0 }]));
      for (const s of sessions) {
        const b = byWeek.get(monday(s.date));
        if (b && s.date <= anchor) {
          b.sessions++;
          b.sets += s.sets;
          b.volumeKg += s.volumeKg;
        }
      }
      const weeks = [...byWeek.values()];
      const activeWeeks = weeks.filter((w) => w.sessions > 0).length;
      const windowWeeks = Math.max(1, Math.min(12, Math.ceil((daysBetween(monday(first), anchorWeek) + 7) / 7)));
      const inWindow = weeks.slice(12 - windowWeeks).reduce((a, w) => a + w.sessions, 0);

      // Week streaks (consecutive Monday-weeks with ≥ 1 session).
      const wkSet = new Set(sessions.map((s) => monday(s.date)));
      const sortedWeeks = [...wkSet].sort();
      let longest = 0;
      let run = 0;
      let prevW: string | null = null;
      for (const w of sortedWeeks) {
        run = prevW && addDays(prevW, 7) === w ? run + 1 : 1;
        longest = Math.max(longest, run);
        prevW = w;
      }
      let streak = 0;
      let w = monday(today);
      if (!wkSet.has(w)) w = addDays(w, -7); // this week may not have a session yet
      while (wkSet.has(w)) {
        streak++;
        w = addDays(w, -7);
      }

      const weekday = [0, 0, 0, 0, 0, 0, 0];
      for (const s of sessions) weekday[(new Date(toMs(s.date)).getUTCDay() + 6) % 7]++;

      // Muscle groups: sets per group over the last 4 weeks to the anchor, else 12 weeks.
      let muscles = null;
      for (const days of [28, 84]) {
        const from = addDays(anchor, -(days - 1));
        const win = sessions.filter((s) => s.date >= from && s.date <= anchor);
        if (win.length < T.muscleSessions) continue;
        const g = new Map<string, number>();
        for (const s of win) for (const e of s.ex) g.set(muscleGroup(nameOf(e.k)), (g.get(muscleGroup(nameOf(e.k))) ?? 0) + e.n);
        muscles = {
          days,
          from,
          to: anchor,
          sessions: win.length,
          groups: [...g.entries()].map(([group, sets]) => ({ group, sets, perWeek: Math.round((sets / (days / 7)) * 10) / 10 })).sort((a, b) => b.sets - a.sets),
        };
        break;
      }

      // Workouts by template/title, last 12 weeks to the anchor.
      const tFrom = addDays(anchor, -83);
      const tm = new Map<string, { title: string; sessions: number; sets: number; volumeKg: number }>();
      for (const s of sessions)
        if (s.date >= tFrom && s.date <= anchor) {
          const r = tm.get(s.title) ?? { title: s.title, sessions: 0, sets: 0, volumeKg: 0 };
          r.sessions++;
          r.sets += s.sets;
          r.volumeKg += s.volumeKg;
          tm.set(s.title, r);
        }
      const templates = [...tm.values()].sort((a, b) => b.sessions - a.sessions);

      training = {
        total: sessions.length,
        first,
        last,
        anchor,
        current,
        weeks: activeWeeks >= T.volumeActiveWeeks ? weeks : null,
        perWeek: Math.round((inWindow / windowWeeks) * 10) / 10,
        windowWeeks,
        streakWeeks: streak,
        longestStreakWeeks: longest,
        weekday: sessions.length >= T.weekdayMin ? weekday : null,
        muscles,
        templates: templates.length >= 2 && templates.reduce((a, t) => a + t.sessions, 0) >= T.sessionsMin ? templates.slice(0, 6) : null,
        templatesFrom: tFrom,
      };
    }

    // ── Strength ──
    let strength = null;
    if (sessions.length >= T.sessionsMin) {
      const perLift = new Map<string, { d: string; e: number; w: number; r: number }[]>();
      for (const s of sessions)
        for (const e of s.ex) if (e.e > 0) (perLift.get(e.k) ?? perLift.set(e.k, []).get(e.k)!).push({ d: s.date, e: e.e, w: e.w, r: e.r });
      const last = sessions[sessions.length - 1].date;
      const recentFrom = addDays(last, -364);
      const ranked = [...perLift.entries()]
        .filter(([, xs]) => xs.length >= T.liftSessions)
        .map(([k, xs]) => ({ k, xs, recent: xs.filter((x) => x.d >= recentFrom).length }))
        .sort((a, b) => b.recent - a.recent || b.xs.length - a.xs.length);
      const lifts = ranked.slice(0, 4).map(({ k, xs }) => {
        let best = xs[0];
        for (const x of xs) if (x.e > best.e) best = x;
        const series = xs.slice(-40).map((x) => ({ d: x.d, e: x.e }));
        const lastX = xs[xs.length - 1];
        const from90 = addDays(lastX.d, -90);
        const base = xs.find((x) => x.d >= from90);
        const change90 = base && base !== lastX ? Math.round((lastX.e - base.e) * 10) / 10 : null;
        return { name: nameOf(k), group: muscleGroup(nameOf(k)), sessions: xs.length, best, latest: lastX, series, change90, change90From: base?.d ?? null };
      });
      // PRs: e1RM above every earlier session of that lift (with some history), last 30 days.
      const prFrom = addDays(today, -29);
      const recentPRs: { name: string; date: string; e: number; prev: number; w: number; r: number }[] = [];
      for (const [k, xs] of perLift) {
        let top = 0;
        xs.forEach((x, i) => {
          if (i >= T.prHistory && x.e > top && x.d >= prFrom) recentPRs.push({ name: nameOf(k), date: x.d, e: x.e, prev: top, w: x.w, r: x.r });
          top = Math.max(top, x.e);
        });
      }
      recentPRs.sort((a, b) => (a.date < b.date ? 1 : -1));
      const sessions30 = sessions.filter((s) => s.date >= prFrom).length;
      if (lifts.length) strength = { lifts, recentPRs: recentPRs.slice(0, 8), sessions30 };
    }

    // ── Nutrition (complete days only; today excluded as unfinished) ──
    let nutrition = null;
    const days = foodDaysOf(food);
    const from28 = addDays(today, -28);
    const complete28 = [...days.entries()].filter(([d, x]) => d >= from28 && x.kcal >= T.foodDayKcal);
    const partial28 = [...days.entries()].filter(([d, x]) => d >= from28 && x.kcal < T.foodDayKcal).length;
    if (complete28.length >= T.foodDaysMin) {
      const goal = profile?.calorieGoal ?? 2200;
      const avgKcal = complete28.reduce((a, [, x]) => a + x.kcal, 0) / complete28.length;
      const within = complete28.filter(([, x]) => Math.abs(x.kcal - goal) <= goal * 0.1).length;
      const under = complete28.filter(([, x]) => x.kcal < goal * 0.9).length;
      const pDays = complete28.filter(([, x]) => x.hasProtein);
      const trackProtein = profile?.trackProtein ?? true;
      const proteinG = profile?.proteinG ?? 160;
      const protein =
        trackProtein && pDays.length >= T.foodDaysMin
          ? {
              avg: Math.round(pDays.reduce((a, [, x]) => a + x.protein, 0) / pDays.length),
              target: proteinG,
              hit: pDays.filter(([, x]) => x.protein >= proteinG).length,
              days: pDays.length,
            }
          : null;

      // Energy balance: avg intake minus the trend's change, ≈ 7700 kcal per kg.
      const wp = weights.map((w) => ({ date: w.date, v: w.weightKg }));
      const tr = wp.length ? trend(wp) : [];
      let maintenance = null;
      const w28 = weights.filter((w) => w.date >= from28 && w.date < today);
      if (complete28.length >= T.balanceFoodDays && w28.length >= T.balanceWeighIns && daysBetween(w28[0].date, w28[w28.length - 1].date) >= 14) {
        const a = trendAt(tr, w28[0].date)!;
        const b = trendAt(tr, w28[w28.length - 1].date)!;
        const perDay = (b - a) / daysBetween(w28[0].date, w28[w28.length - 1].date);
        maintenance = { kcal: Math.round((avgKcal - perDay * 7700) / 50) * 50, trendKgPerWeek: Math.round(perDay * 7 * 100) / 100, foodDays: complete28.length, weighIns: w28.length };
      }

      // Weekly intake vs weekly trend change (complete weeks only).
      const pts: { x: number; y: number }[] = [];
      for (let i = 1; i <= 16; i++) {
        const ws = addDays(monday(today), -7 * i);
        const we = addDays(ws, 6);
        const dd = [...days.entries()].filter(([d, x]) => d >= ws && d <= we && x.kcal >= T.foodDayKcal);
        const wIn = weights.filter((w) => w.date >= ws && w.date <= we);
        const t0 = trendAt(tr, addDays(ws, -1));
        const t1 = trendAt(tr, we);
        if (dd.length >= 4 && wIn.length >= 2 && t0 !== undefined && t1 !== undefined)
          pts.push({ x: dd.reduce((a, [, x]) => a + x.kcal, 0) / dd.length, y: t1 - t0 });
      }
      let correlation = null;
      if (pts.length >= T.corrWeeks) {
        const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
        const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
        const sxy = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
        const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
        const syy = pts.reduce((a, p) => a + (p.y - my) ** 2, 0);
        const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
        correlation = { r: Math.round(r * 100) / 100, weeks: pts.length, kgPer100kcal: sxx ? Math.round(((sxy / sxx) * 100) * 1000) / 1000 : 0 };
      }

      nutrition = {
        days: complete28.length,
        partialDays: partial28,
        avgKcal: Math.round(avgKcal),
        goal,
        within,
        under,
        over: complete28.length - within - under,
        protein,
        maintenance,
        correlation,
      };
    }

    return {
      thresholds: T,
      weights: weights.map((w) => [w.date, Math.round(w.weightKg * 1000) / 1000] as [string, number]),
      goalWeightKg: profile?.goalWeightKg ?? null,
      training,
      strength,
      nutrition,
    };
}
