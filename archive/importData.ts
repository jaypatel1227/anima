/**
 * ARCHIVED — not part of the app. This one-off Strong/SWT history importer
 * used to live in convex/importData.ts. It is not imported, built, typechecked
 * or deployed. Kept for reference; see archive/README.md.
 *
 * Original imports were from convex/_generated, convex/schema and
 * convex/exerciseLog (paths below are left as they were for reference).
 */
import { internalMutation, internalQuery } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { setTagV } from "./schema";
import { insertWorkout } from "./exerciseLog";

/**
 * One-off history import (weigh-ins from a weight-tracker export, sessions from
 * a Strong export). Internal: only callable with deploy credentials, driven by
 * scripts/import-history.mjs, which parses the CSVs and sends batches:
 *   npx convex run [--prod] importData:importBatch '{...}'
 * Idempotent: a weigh-in is skipped when the user already has one that day
 * (their own entries are never overwritten); a session is skipped when one with
 * the same externalId (source start time) already exists that day.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const findUser = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const u = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email.toLowerCase()))
      .unique();
    return u ? { userId: u._id, email: u.email ?? null } : null;
  },
});

export const importBatch = internalMutation({
  args: {
    userId: v.id("users"),
    weights: v.optional(v.array(v.object({ date: v.string(), weightKg: v.number() }))),
    workouts: v.optional(
      v.array(
        v.object({
          externalId: v.string(),
          date: v.string(),
          startedAt: v.number(),
          durationSec: v.number(),
          title: v.string(),
          notes: v.optional(v.string()),
          exercises: v.array(
            v.object({
              name: v.string(),
              kind: v.union(v.literal("strength"), v.literal("cardio")),
              sets: v.optional(
                v.array(v.object({ reps: v.number(), weightKg: v.number(), tag: v.optional(setTagV) })),
              ),
              durationMin: v.optional(v.number()),
              distanceKm: v.optional(v.number()),
            }),
          ),
        }),
      ),
    ),
  },
  handler: async (ctx, { userId, weights = [], workouts = [] }) => {
    if (!(await ctx.db.get(userId))) throw new ConvexError("No such user");
    const res = { weightsInserted: 0, weightsSkipped: [] as string[], workoutsInserted: 0, workoutsSkipped: [] as string[] };

    for (const w of weights) {
      if (!DATE_RE.test(w.date) || !(w.weightKg >= 20 && w.weightKg <= 400)) throw new ConvexError(`Bad weigh-in ${w.date}`);
      const existing = await ctx.db
        .query("weights")
        .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", w.date))
        .first();
      if (existing) {
        res.weightsSkipped.push(w.date);
        continue;
      }
      // The export has no time of day: createdAt = noon UTC of that date.
      await ctx.db.insert("weights", { userId, date: w.date, weightKg: w.weightKg, createdAt: Date.parse(w.date + "T12:00:00Z"), source: "swt" });
      res.weightsInserted++;
    }

    for (const w of workouts) {
      if (!DATE_RE.test(w.date)) throw new ConvexError(`Bad date ${w.date}`);
      if (w.exercises.length > 60) throw new ConvexError(`Too many exercises in ${w.externalId}`);
      const sameDay = await ctx.db
        .query("workouts")
        .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", w.date))
        .collect();
      if (sameDay.some((x) => x.externalId === w.externalId)) {
        res.workoutsSkipped.push(w.externalId);
        continue;
      }
      await insertWorkout(ctx, {
        userId,
        date: w.date,
        title: w.title.trim().slice(0, 80) || "Workout",
        notes: w.notes?.trim().slice(0, 1000) || undefined,
        exercises: w.exercises.map((e) => ({
          name: e.name.trim().slice(0, 80),
          kind: e.kind,
          ...(e.sets ? { sets: e.sets.map((s) => ({ ...s, done: true })) } : {}),
          ...(e.durationMin !== undefined ? { durationMin: e.durationMin } : {}),
          ...(e.distanceKm !== undefined ? { distanceKm: e.distanceKm } : {}),
        })),
        status: "done",
        startedAt: w.startedAt,
        durationSec: w.durationSec,
        source: "strong",
        externalId: w.externalId,
        createdAt: w.startedAt,
        updatedAt: w.startedAt + w.durationSec * 1000,
      });
      res.workoutsInserted++;
    }
    return res;
  },
});

/** Row counts for one user (verification). */
export const counts = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const weights = await ctx.db.query("weights").withIndex("by_user_date", (q) => q.eq("userId", userId)).collect();
    const workouts = await ctx.db.query("workouts").withIndex("by_user_date", (q) => q.eq("userId", userId)).collect();
    let sets = 0;
    for (const w of workouts) for (const e of w.exercises) sets += (e.sets ?? []).length;
    const log = await ctx.db.query("exerciseLog").withIndex("by_user_key_date", (q) => q.eq("userId", userId)).collect();
    const names = await ctx.db.query("exerciseNames").withIndex("by_user_key", (q) => q.eq("userId", userId)).collect();
    return {
      weights: weights.length,
      weightsImported: weights.filter((w) => w.source === "swt").length,
      workouts: workouts.length,
      workoutsImported: workouts.filter((w) => w.source === "strong").length,
      sets,
      setsImported: workouts.filter((w) => w.source === "strong").reduce((a, w) => a + w.exercises.reduce((b, e) => b + (e.sets ?? []).length, 0), 0),
      exerciseLogRows: log.length,
      exerciseNames: names.length,
      firstWeight: weights[0] ? { date: weights[0].date, kg: weights[0].weightKg } : null,
      lastWeight: weights.length ? { date: weights[weights.length - 1].date, kg: weights[weights.length - 1].weightKg } : null,
    };
  },
});
