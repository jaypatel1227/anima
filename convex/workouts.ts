import { query, mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { exerciseV } from "./schema";
import { requireUser, checkDate, checkNum, clean } from "./lib";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { paginationOptsValidator } from "convex/server";
import { insertWorkout, syncWorkout } from "./exerciseLog";

export function burned(w: Doc<"workouts">) {
  if (w.kcalBurned !== undefined) return w.kcalBurned;
  return w.exercises.reduce((s, e) => s + (e.done === false ? 0 : (e.kcal ?? 0)), 0);
}

export const byDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("workouts")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
      .collect();
    return rows.map((w) => ({ ...w, burned: burned(w) }));
  },
});

/** Newest-first sessions, one page at a time (Workouts → History). */
export const historyPage = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return { page: [], isDone: true, continueCursor: "" };
    const res = await ctx.db
      .query("workouts")
      .withIndex("by_user_date", (q) => q.eq("userId", userId))
      .order("desc")
      .paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 50) });
    return { ...res, page: res.page.map((w) => ({ ...w, burned: burned(w) })) };
  },
});

/** Sessions on or after a date (bounded window, e.g. the last 7 days' stats). */
export const since = query({
  args: { from: v.string() },
  handler: async (ctx, { from }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("workouts")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", from))
      .take(100);
    return rows.map((w) => ({ ...w, burned: burned(w) }));
  },
});

export const get = query({
  args: { id: v.id("workouts") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    const w = await ctx.db.get(id);
    if (!w || w.userId !== userId) return null;
    return w;
  },
});

export const save = mutation({
  args: {
    id: v.optional(v.id("workouts")),
    date: v.string(),
    title: v.string(),
    notes: v.optional(v.string()),
    exercises: v.array(exerciseV),
    kcalBurned: v.optional(v.number()),
    templateId: v.optional(v.id("workoutTemplates")),
    // "active" keeps a template session open; "done" finishes it and drops
    // sets/cardio that were never confirmed.
    status: v.optional(v.union(v.literal("active"), v.literal("done"))),
  },
  handler: async (ctx, { id, ...a }) => {
    const userId = await requireUser(ctx);
    checkDate(a.date);
    checkNum(a.kcalBurned, "calories burned", 10000);
    if (a.exercises.length > 60) throw new ConvexError("Too many exercises");
    if (a.templateId) {
      const t = await ctx.db.get(a.templateId);
      if (!t || t.userId !== userId) throw new ConvexError("Template not found");
    }
    let input = a.exercises;
    if (a.status === "done")
      input = input
        .filter((e) => e.done !== false)
        .map((e) => (e.sets ? { ...e, sets: e.sets.filter((s) => s.done !== false) } : e))
        .filter((e) => e.kind === "cardio" || (e.sets?.length ?? 0) > 0);
    const exercises = input.map((e) => {
      checkNum(e.durationMin, "duration", 1440);
      checkNum(e.distanceKm, "distance", 1000);
      checkNum(e.kcal, "calories", 10000);
      for (const s of e.sets ?? []) {
        checkNum(s.reps, "reps", 1000);
        checkNum(s.weightKg, "weight", 1000);
      }
      return { ...e, name: clean(e.name, 80) };
    });
    const doc = {
      date: a.date,
      title: a.title.trim().slice(0, 80) || "Workout",
      notes: a.notes?.trim().slice(0, 1000) || undefined,
      exercises,
      kcalBurned: a.kcalBurned,
      status: a.status,
      updatedAt: Date.now(),
    };
    if (id) {
      const row = await ctx.db.get(id);
      if (!row || row.userId !== userId) throw new ConvexError("Not found");
      await ctx.db.replace(id, {
        ...row,
        ...doc,
        kcalBurned: a.kcalBurned,
        templateId: a.templateId ?? row.templateId,
        status: a.status ?? (row.status === "active" ? "active" : row.status),
      });
      await syncWorkout(ctx, row, await ctx.db.get(id));
      return id;
    }
    if (a.templateId) Object.assign(doc, { templateId: a.templateId });
    return await insertWorkout(ctx, { ...doc, userId, createdAt: Date.now() });
  },
});

export const remove = mutation({
  args: { id: v.id("workouts") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) throw new ConvexError("Not found");
    await ctx.db.delete(id);
    await syncWorkout(ctx, row, null);
  },
});

/** Distinct exercise names used before, most frequent first. */
export const exerciseNames = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("exerciseNames")
      .withIndex("by_user_key", (q) => q.eq("userId", userId))
      .take(1000);
    return rows
      .map(({ name, kind, count }) => ({ name, kind, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  },
});

/** Per-session best set and Epley e1RM for one exercise (oldest first). */
export const progress = query({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const key = name.trim().toLowerCase();
    // Newest 500 sessions of this exercise, returned oldest first.
    const rows = await ctx.db
      .query("exerciseLog")
      .withIndex("by_user_key_date", (q) => q.eq("userId", userId).eq("key", key))
      .order("desc")
      .take(500);
    return rows.reverse().map((r) => ({
      date: r.date,
      bestWeightKg: r.bestWeightKg,
      bestReps: r.bestReps,
      e1rmKg: r.e1rmKg,
      volumeKg: r.volumeKg,
      durationMin: r.durationMin,
      distanceKm: r.distanceKm,
    }));
  },
});

/**
 * Most recent completed performance of each named exercise (case-insensitive),
 * optionally ignoring one session (the one being logged).
 */
export const lastPerformance = query({
  args: { names: v.array(v.string()), excludeId: v.optional(v.id("workouts")) },
  handler: async (ctx, { names, excludeId }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return {};
    return await lastFor(ctx, userId, names, excludeId);
  },
});

export type LastPerf = {
  date: string;
  sets: { reps: number; weightKg: number }[];
  durationMin?: number;
  distanceKm?: number;
};

export async function lastFor(
  ctx: QueryCtx,
  userId: Id<"users">,
  names: string[],
  excludeId?: Id<"workouts">,
): Promise<Record<string, LastPerf>> {
  const keys = [...new Set(names.slice(0, 60).map((n) => n.trim().toLowerCase()).filter(Boolean))];
  const out: Record<string, LastPerf> = {};
  await Promise.all(
    keys.map(async (key) => {
      // A few newest rows: skip the excluded session, prefer the latest-created on the same day.
      const rows = (
        await ctx.db
          .query("exerciseLog")
          .withIndex("by_user_key_date", (q) => q.eq("userId", userId).eq("key", key))
          .order("desc")
          .take(6)
      ).filter((r) => r.workoutId !== excludeId);
      rows.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
      const r = rows[0];
      if (r) out[key] = { date: r.date, sets: r.sets, durationMin: r.durationMin, distanceKm: r.distanceKm };
    }),
  );
  return out;
}
