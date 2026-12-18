import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";

export const meal = v.union(
  v.literal("breakfast"),
  v.literal("lunch"),
  v.literal("dinner"),
  v.literal("snacks"),
);

export const per100 = v.object({
  kcal: v.number(),
  protein: v.optional(v.number()),
  carbs: v.optional(v.number()),
  fat: v.optional(v.number()),
});

// `done` is only set on sessions started from a template: false = planned but
// not yet confirmed. Sets without it (free-form sessions) count as done.
// Archived import metadata (see archive/): optional set tag from Strong
// imports; the active app never writes it.
export const setTagV = v.union(v.literal("warmup"), v.literal("drop"), v.literal("failure"));
export const setV = v.object({
  reps: v.number(),
  weightKg: v.number(),
  done: v.optional(v.boolean()),
  tag: v.optional(setTagV),
});

export const exerciseV = v.object({
  name: v.string(),
  kind: v.union(v.literal("strength"), v.literal("cardio")),
  sets: v.optional(v.array(setV)),
  durationMin: v.optional(v.number()),
  distanceKm: v.optional(v.number()),
  kcal: v.optional(v.number()),
  done: v.optional(v.boolean()),
});

/** One exercise in a workout template, with optional targets. */
export const templateExerciseV = v.object({
  name: v.string(),
  kind: v.union(v.literal("strength"), v.literal("cardio")),
  targetSets: v.optional(v.number()),
  targetReps: v.optional(v.number()),
  targetWeightKg: v.optional(v.number()),
  targetDurationMin: v.optional(v.number()),
  targetDistanceKm: v.optional(v.number()),
});

export default defineSchema({
  ...authTables,

  profiles: defineTable({
    userId: v.id("users"),
    calorieGoal: v.number(),
    proteinG: v.number(),
    carbsG: v.number(),
    fatG: v.number(),
    units: v.union(v.literal("imperial"), v.literal("metric")),
    subtractExercise: v.boolean(),
    goalWeightKg: v.optional(v.number()),
    // Which macros the user tracks. Missing = default (protein on, carbs/fat off).
    trackProtein: v.optional(v.boolean()),
    trackCarbs: v.optional(v.boolean()),
    trackFat: v.optional(v.boolean()),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  // Dates are the user's local calendar day as YYYY-MM-DD.
  foodEntries: defineTable({
    userId: v.id("users"),
    date: v.string(),
    meal,
    // Empty string for an unnamed quick add (shown as "Quick add").
    name: v.string(),
    brand: v.optional(v.string()),
    kcal: v.number(),
    protein: v.optional(v.number()),
    carbs: v.optional(v.number()),
    fat: v.optional(v.number()),
    grams: v.optional(v.number()),
    per100: v.optional(per100),
    servingG: v.optional(v.number()),
    source: v.union(v.literal("off"), v.literal("quick")),
    offCode: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user_date", ["userId", "date"])
    .index("by_user_created", ["userId", "createdAt"]),

  weights: defineTable({
    userId: v.id("users"),
    date: v.string(),
    weightKg: v.number(),
    createdAt: v.number(),
    // Archived import metadata (see archive/); kept optional for existing rows.
    source: v.optional(v.literal("swt")),
  }).index("by_user_date", ["userId", "date"]),

  workouts: defineTable({
    userId: v.id("users"),
    date: v.string(),
    title: v.string(),
    notes: v.optional(v.string()),
    exercises: v.array(exerciseV),
    kcalBurned: v.optional(v.number()),
    // Set when the session was started from a template.
    templateId: v.optional(v.id("workoutTemplates")),
    // "active" while a template session is being logged; missing/"done" otherwise.
    status: v.optional(v.union(v.literal("active"), v.literal("done"))),
    // Archived import metadata (see archive/); kept optional for existing rows.
    startedAt: v.optional(v.number()),
    durationSec: v.optional(v.number()),
    source: v.optional(v.literal("strong")),
    externalId: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user_date", ["userId", "date"]),

  // Derived from workouts (convex/exerciseLog.ts keeps it in sync on every
  // write): one row per exercise per session with its completed work, so
  // progress / "last time" read one exercise's rows instead of every session.
  exerciseLog: defineTable({
    userId: v.id("users"),
    workoutId: v.id("workouts"),
    key: v.string(), // lowercased name
    name: v.string(),
    kind: v.union(v.literal("strength"), v.literal("cardio")),
    date: v.string(),
    createdAt: v.number(), // the session's createdAt (orders same-day sessions)
    sets: v.array(v.object({ reps: v.number(), weightKg: v.number() })),
    durationMin: v.optional(v.number()),
    distanceKm: v.optional(v.number()),
    bestWeightKg: v.number(),
    bestReps: v.number(),
    e1rmKg: v.number(),
    volumeKg: v.number(),
  })
    .index("by_user_key_date", ["userId", "key", "date"])
    .index("by_workout", ["workoutId"]),

  // Derived: distinct exercise names per user with how many sessions use them.
  exerciseNames: defineTable({
    userId: v.id("users"),
    key: v.string(),
    name: v.string(),
    kind: v.union(v.literal("strength"), v.literal("cardio")),
    count: v.number(),
  }).index("by_user_key", ["userId", "key"]),

  // Derived (convex/exerciseLog.ts keeps it in sync): one compact row per
  // finished session for Analytics: totals plus each strength exercise's
  // best e1RM / volume / set count, so the page reads ~1 small row per session.
  sessionStats: defineTable({
    userId: v.id("users"),
    workoutId: v.id("workouts"),
    date: v.string(),
    title: v.string(),
    sets: v.number(),
    volumeKg: v.number(),
    cardioMin: v.number(),
    durationSec: v.optional(v.number()),
    // k = exercise key (lowercased name), e = e1RM kg, w/r = best set, v = volume kg, n = sets
    ex: v.array(v.object({ k: v.string(), e: v.number(), w: v.number(), r: v.number(), v: v.number(), n: v.number() })),
  })
    .index("by_user_date", ["userId", "date"])
    .index("by_workout", ["workoutId"]),

  // Per-exercise UI preferences (synced across devices): which unit the
  // weight picker steps in for that exercise.
  exercisePrefs: defineTable({
    userId: v.id("users"),
    key: v.string(), // lowercased exercise name
    weightUnit: v.union(v.literal("lb"), v.literal("kg")),
    updatedAt: v.number(),
  }).index("by_user_key", ["userId", "key"]),

  workoutTemplates: defineTable({
    userId: v.id("users"),
    name: v.string(),
    exercises: v.array(templateExerciseV),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  // One row per user: template for each weekday, Monday first (null = rest).
  weekPlans: defineTable({
    userId: v.id("users"),
    days: v.array(v.union(v.id("workoutTemplates"), v.null())),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),
});
