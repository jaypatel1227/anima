import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireUser, checkNum } from "./lib";

export const DEFAULTS = {
  calorieGoal: 2200,
  proteinG: 160,
  carbsG: 220,
  fatG: 70,
  units: "imperial" as const,
  subtractExercise: false,
  // Only protein is tracked by default; carbs and fat are opt-in.
  trackProtein: true,
  trackCarbs: false,
  trackFat: false,
};

export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const p = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    return {
      ...DEFAULTS,
      goalWeightKg: undefined as number | undefined,
      ...(p ?? {}),
      trackProtein: p?.trackProtein ?? DEFAULTS.trackProtein,
      trackCarbs: p?.trackCarbs ?? DEFAULTS.trackCarbs,
      trackFat: p?.trackFat ?? DEFAULTS.trackFat,
      isDefault: !p,
    };
  },
});

export const update = mutation({
  args: {
    calorieGoal: v.optional(v.number()),
    proteinG: v.optional(v.number()),
    carbsG: v.optional(v.number()),
    fatG: v.optional(v.number()),
    units: v.optional(v.union(v.literal("imperial"), v.literal("metric"))),
    subtractExercise: v.optional(v.boolean()),
    goalWeightKg: v.optional(v.union(v.number(), v.null())),
    trackProtein: v.optional(v.boolean()),
    trackCarbs: v.optional(v.boolean()),
    trackFat: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    checkNum(args.calorieGoal, "calorie goal", 20000);
    checkNum(args.proteinG, "protein", 2000);
    checkNum(args.carbsG, "carbs", 2000);
    checkNum(args.fatG, "fat", 2000);
    const { goalWeightKg, ...rest } = args;
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    for (const [k, val] of Object.entries(rest)) if (val !== undefined) patch[k] = val;
    if (goalWeightKg !== undefined) patch.goalWeightKg = goalWeightKg ?? undefined;
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, patch);
    } else {
      await ctx.db.insert("profiles", {
        userId,
        ...DEFAULTS,
        ...(patch as object),
        updatedAt: Date.now(),
      } as never);
    }
  },
});
