import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

/**
 * Derived tables kept in step with `workouts` so the read paths stay small
 * however long the history gets:
 * - `exerciseLog`: one row per exercise per session with its completed work
 *   (progress chart, "last time" prefill read one exercise's rows by index).
 * - `exerciseNames`: distinct names per user with a session count
 *   (autocomplete / progress chips read ~dozens of tiny rows).
 * Every write to `workouts` must call syncWorkout(before, after).
 */

type W = Doc<"workouts">;
type Ex = W["exercises"][number];

const doneSets = (e: Ex) => (e.sets ?? []).filter((s) => s.done !== false);

/** Log rows for one session: completed work only, one row per exercise name. */
function logRows(w: W) {
  const byKey = new Map<string, Omit<Doc<"exerciseLog">, "_id" | "_creationTime">>();
  for (const e of w.exercises) {
    if (e.done === false) continue;
    const sets = doneSets(e).map(({ reps, weightKg }) => ({ reps, weightKg }));
    if (e.kind === "strength" && sets.length === 0) continue;
    const key = e.name.trim().toLowerCase();
    const row = byKey.get(key);
    if (row) {
      // Same exercise twice in one session: one row with all its sets.
      row.sets.push(...sets);
      if (e.durationMin !== undefined) row.durationMin = (row.durationMin ?? 0) + e.durationMin;
      if (e.distanceKm !== undefined) row.distanceKm = (row.distanceKm ?? 0) + e.distanceKm;
    } else
      byKey.set(key, {
        userId: w.userId,
        workoutId: w._id,
        key,
        name: e.name,
        kind: e.kind,
        date: w.date,
        createdAt: w.createdAt,
        sets,
        durationMin: e.durationMin,
        distanceKm: e.distanceKm,
        bestWeightKg: 0,
        bestReps: 0,
        e1rmKg: 0,
        volumeKg: 0,
      });
  }
  for (const row of byKey.values()) {
    let best = { weightKg: 0, reps: 0, e1rm: 0 };
    let volume = 0;
    for (const s of row.sets) {
      const e1rm = s.reps > 0 ? (s.reps === 1 ? s.weightKg : s.weightKg * (1 + s.reps / 30)) : 0;
      volume += s.reps * s.weightKg;
      if (e1rm > best.e1rm || (e1rm === best.e1rm && s.weightKg > best.weightKg))
        best = { weightKg: s.weightKg, reps: s.reps, e1rm };
    }
    Object.assign(row, {
      bestWeightKg: best.weightKg,
      bestReps: best.reps,
      e1rmKg: Math.round(best.e1rm * 10) / 10,
      volumeKg: Math.round(volume),
    });
  }
  return [...byKey.values()];
}

/** Compact Analytics row for a finished session (null while active / empty). */
export function statsRow(w: W): Omit<Doc<"sessionStats">, "_id" | "_creationTime"> | null {
  if (w.status === "active") return null;
  const rows = logRows(w);
  const strength = rows.filter((r) => r.kind === "strength" && r.sets.length);
  const cardioMin = rows.filter((r) => r.kind === "cardio").reduce((a, r) => a + (r.durationMin ?? 0), 0);
  if (!strength.length && !rows.length) return null;
  return {
    userId: w.userId,
    workoutId: w._id,
    date: w.date,
    title: w.title,
    sets: strength.reduce((a, r) => a + r.sets.length, 0),
    volumeKg: strength.reduce((a, r) => a + r.volumeKg, 0),
    cardioMin: Math.round(cardioMin),
    durationSec: w.durationSec,
    ex: strength.map((r) => ({ k: r.key, e: r.e1rmKg, w: r.bestWeightKg, r: r.bestReps, v: r.volumeKg, n: r.sets.length })),
  };
}

export async function syncStats(ctx: MutationCtx, workoutId: Id<"workouts">, after: W | null) {
  for (const r of await ctx.db.query("sessionStats").withIndex("by_workout", (q) => q.eq("workoutId", workoutId)).collect())
    await ctx.db.delete(r._id);
  const row = after ? statsRow(after) : null;
  if (row) await ctx.db.insert("sessionStats", row);
}

/** Distinct exercise names in a session (planned ones included), by key. */
function nameKeys(w: W | null) {
  const m = new Map<string, { name: string; kind: Ex["kind"] }>();
  for (const e of w?.exercises ?? []) {
    const name = e.name.trim();
    if (name) m.set(name.toLowerCase(), m.get(name.toLowerCase()) ?? { name, kind: e.kind });
  }
  return m;
}

async function bumpName(ctx: MutationCtx, userId: Id<"users">, key: string, name: string, kind: Ex["kind"], by: number) {
  const row = await ctx.db
    .query("exerciseNames")
    .withIndex("by_user_key", (q) => q.eq("userId", userId).eq("key", key))
    .unique();
  if (row) {
    const count = row.count + by;
    if (count <= 0) await ctx.db.delete(row._id);
    else await ctx.db.patch(row._id, { count });
  } else if (by > 0) await ctx.db.insert("exerciseNames", { userId, key, name, kind, count: by });
}

/** Bring the derived rows in line after a session was inserted, replaced or deleted. */
export async function syncWorkout(ctx: MutationCtx, before: W | null, after: W | null) {
  const w = after ?? before;
  if (!w) return;
  for (const r of await ctx.db.query("exerciseLog").withIndex("by_workout", (q) => q.eq("workoutId", w._id)).collect())
    await ctx.db.delete(r._id);
  if (after) for (const r of logRows(after)) await ctx.db.insert("exerciseLog", r);
  await syncStats(ctx, w._id, after);
  const old = nameKeys(before);
  const cur = nameKeys(after);
  for (const [k, n] of old) if (!cur.has(k)) await bumpName(ctx, w.userId, k, n.name, n.kind, -1);
  for (const [k, n] of cur) if (!old.has(k)) await bumpName(ctx, w.userId, k, n.name, n.kind, +1);
}

/** Insert a session and its derived rows. */
export async function insertWorkout(ctx: MutationCtx, doc: Omit<W, "_id" | "_creationTime">) {
  const id = await ctx.db.insert("workouts", doc);
  await syncWorkout(ctx, null, (await ctx.db.get(id))!);
  return id;
}
