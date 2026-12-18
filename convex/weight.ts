import { query, mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireUser, checkDate } from "./lib";

export const between = query({
  args: { from: v.string(), to: v.string() },
  handler: async (ctx, { from, to }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("weights")
      .withIndex("by_user_date", (q) =>
        q.eq("userId", userId).gte("date", from).lte("date", to),
      )
      .collect();
  },
});

/** Latest weigh-ins on or before a date (newest first). */
export const latest = query({
  args: { onOrBefore: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { onOrBefore, limit }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("weights")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).lte("date", onOrBefore))
      .order("desc")
      .take(Math.min(limit ?? 30, 400));
  },
});

/** One weigh-in per day: logging again on the same date replaces it. */
export const log = mutation({
  args: { date: v.string(), weightKg: v.number() },
  handler: async (ctx, { date, weightKg }) => {
    const userId = await requireUser(ctx);
    checkDate(date);
    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 400)
      throw new ConvexError("That weight looks off");
    const existing = await ctx.db
      .query("weights")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("date", date))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, { weightKg, createdAt: Date.now() });
      return existing._id;
    }
    return await ctx.db.insert("weights", { userId, date, weightKg, createdAt: Date.now() });
  },
});

export const remove = mutation({
  args: { id: v.id("weights") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) throw new ConvexError("Not found");
    await ctx.db.delete(id);
  },
});
