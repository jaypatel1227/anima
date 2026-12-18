import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireUser } from "./lib";

/** Per-exercise weight-picker unit, keyed by lowercased exercise name. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return {};
    const rows = await ctx.db.query("exercisePrefs").withIndex("by_user_key", (q) => q.eq("userId", userId)).take(1000);
    return Object.fromEntries(rows.map((r) => [r.key, r.weightUnit])) as Record<string, "lb" | "kg">;
  },
});

export const setUnit = mutation({
  args: { name: v.string(), unit: v.union(v.literal("lb"), v.literal("kg")) },
  handler: async (ctx, { name, unit }) => {
    const userId = await requireUser(ctx);
    const key = name.trim().toLowerCase().slice(0, 80);
    if (!key) return;
    const row = await ctx.db.query("exercisePrefs").withIndex("by_user_key", (q) => q.eq("userId", userId).eq("key", key)).unique();
    if (row) {
      if (row.weightUnit !== unit) await ctx.db.patch(row._id, { weightUnit: unit, updatedAt: Date.now() });
    } else await ctx.db.insert("exercisePrefs", { userId, key, weightUnit: unit, updatedAt: Date.now() });
  },
});
