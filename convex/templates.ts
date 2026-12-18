import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v, ConvexError, type Infer } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "./_generated/dataModel";
import { templateExerciseV } from "./schema";
import { requireUser, checkDate, checkNum, clean, weekdayIndex } from "./lib";
import { lastFor } from "./workouts";
import { insertWorkout } from "./exerciseLog";

const EMPTY_WEEK: (Id<"workoutTemplates"> | null)[] = [null, null, null, null, null, null, null];

async function getPlanRow(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("weekPlans")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

async function writePlan(ctx: MutationCtx, userId: Id<"users">, days: (Id<"workoutTemplates"> | null)[]) {
  const row = await getPlanRow(ctx, userId);
  if (row) await ctx.db.patch(row._id, { days, updatedAt: Date.now() });
  else await ctx.db.insert("weekPlans", { userId, days, updatedAt: Date.now() });
}

/** The signed-in user's templates, alphabetical. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("workoutTemplates")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Weekly schedule: 7 entries, Monday first; null = rest day. */
export const plan = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return EMPTY_WEEK;
    const row = await getPlanRow(ctx, userId);
    if (!row) return EMPTY_WEEK;
    // Drop references to templates that no longer exist.
    const days = await Promise.all(
      row.days.map(async (id) => (id && (await ctx.db.get(id))?.userId === userId ? id : null)),
    );
    return days;
  },
});

/** What's planned for a date, plus any session already started from it. */
export const forDate = query({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const row = await getPlanRow(ctx, userId);
    const id = row?.days[weekdayIndex(date)] ?? null;
    const template = id ? await ctx.db.get(id) : null;
    if (!template || template.userId !== userId) return { template: null, session: null };
    const sessions = await ctx.db
      .query("workouts")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
      .collect();
    const session = sessions.find((w) => w.templateId === template._id) ?? null;
    return { template, session };
  },
});

function cleanExercises(exercises: Infer<typeof templateExerciseV>[]) {
  if (exercises.length > 40) throw new ConvexError("Too many exercises");
  return exercises.map((e) => {
    checkNum(e.targetSets, "sets", 50);
    checkNum(e.targetReps, "reps", 1000);
    checkNum(e.targetWeightKg, "weight", 1000);
    checkNum(e.targetDurationMin, "duration", 1440);
    checkNum(e.targetDistanceKm, "distance", 1000);
    const base = { name: clean(e.name, 80), kind: e.kind };
    return e.kind === "strength"
      ? {
          ...base,
          targetSets: e.targetSets ? Math.round(e.targetSets) : undefined,
          targetReps: e.targetReps ? Math.round(e.targetReps) : undefined,
          targetWeightKg: e.targetWeightKg || undefined,
        }
      : {
          ...base,
          targetDurationMin: e.targetDurationMin || undefined,
          targetDistanceKm: e.targetDistanceKm || undefined,
        };
  });
}

/**
 * Create or update a template. If `days` is given (Monday-first indices),
 * the template is assigned to exactly those weekdays: it replaces whatever was
 * on them and is removed from any day not listed.
 */
export const save = mutation({
  args: {
    id: v.optional(v.id("workoutTemplates")),
    name: v.string(),
    exercises: v.array(templateExerciseV),
    days: v.optional(v.array(v.number())),
  },
  handler: async (ctx, { id, name, exercises, days }) => {
    const userId = await requireUser(ctx);
    const doc = { name: clean(name, 60), exercises: cleanExercises(exercises), updatedAt: Date.now() };
    let tid: Id<"workoutTemplates">;
    if (id) {
      const row = await ctx.db.get(id);
      if (!row || row.userId !== userId) throw new ConvexError("Not found");
      await ctx.db.patch(id, doc);
      tid = id;
    } else {
      tid = await ctx.db.insert("workoutTemplates", { ...doc, userId, createdAt: Date.now() });
    }
    if (days) {
      if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new ConvexError("Invalid day");
      const cur = (await getPlanRow(ctx, userId))?.days ?? EMPTY_WEEK;
      const next = cur.map((x, i) => (days.includes(i) ? tid : x === tid ? null : x));
      await writePlan(ctx, userId, next);
    }
    return tid;
  },
});

export const remove = mutation({
  args: { id: v.id("workoutTemplates") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) throw new ConvexError("Not found");
    await ctx.db.delete(id);
    const plan = await getPlanRow(ctx, userId);
    if (plan && plan.days.includes(id))
      await ctx.db.patch(plan._id, { days: plan.days.map((x) => (x === id ? null : x)), updatedAt: Date.now() });
  },
});

/** Assign a template to one weekday (0 = Mon … 6 = Sun), or null for rest. */
export const setDay = mutation({
  args: { day: v.number(), templateId: v.union(v.id("workoutTemplates"), v.null()) },
  handler: async (ctx, { day, templateId }) => {
    const userId = await requireUser(ctx);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw new ConvexError("Invalid day");
    if (templateId) {
      const t = await ctx.db.get(templateId);
      if (!t || t.userId !== userId) throw new ConvexError("Not found");
    }
    const days = [...((await getPlanRow(ctx, userId))?.days ?? EMPTY_WEEK)];
    days[day] = templateId;
    await writePlan(ctx, userId, days);
  },
});

/**
 * Start a session from a template on a date. Sets are prefilled from the
 * template's targets (falling back to last time's numbers) and left
 * unconfirmed (done: false) so logging is tapping to confirm. Returns the
 * existing session if this template was already started that day.
 */
export const start = mutation({
  args: { templateId: v.id("workoutTemplates"), date: v.string() },
  handler: async (ctx, { templateId, date }) => {
    const userId = await requireUser(ctx);
    checkDate(date);
    const t = await ctx.db.get(templateId);
    if (!t || t.userId !== userId) throw new ConvexError("Not found");
    const existing = (
      await ctx.db
        .query("workouts")
        .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
        .collect()
    ).find((w) => w.templateId === templateId);
    if (existing) return existing._id;

    const last = await lastFor(ctx, userId, t.exercises.map((e) => e.name));
    const exercises = t.exercises.map((e) => {
      const prev = last[e.name.toLowerCase()];
      if (e.kind === "cardio")
        return {
          name: e.name,
          kind: e.kind,
          durationMin: e.targetDurationMin ?? prev?.durationMin,
          distanceKm: e.targetDistanceKm ?? prev?.distanceKm,
          done: false,
        };
      const n = e.targetSets ?? (prev?.sets.length || 3);
      const sets = Array.from({ length: n }, (_, i) => {
        const p = prev?.sets[Math.min(i, (prev?.sets.length ?? 1) - 1)];
        return {
          reps: e.targetReps ?? p?.reps ?? 0,
          weightKg: e.targetWeightKg ?? p?.weightKg ?? 0,
          done: false,
        };
      });
      return { name: e.name, kind: e.kind, sets };
    });
    const now = Date.now();
    return await insertWorkout(ctx, {
      userId,
      date,
      title: t.name,
      exercises,
      templateId,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
  },
});
