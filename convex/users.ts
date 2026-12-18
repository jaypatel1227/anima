import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireUser } from "./lib";

export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    return { _id: user._id, name: user.name ?? null, email: user.email ?? null };
  },
});

/** Permanently delete all of the signed-in user's data and their account. */
export const deleteAccount = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    for (const table of ["foodEntries", "weights", "workouts"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_user_date", (q) => q.eq("userId", userId))
        .collect();
      for (const r of rows) await ctx.db.delete(r._id);
    }
    // Derived workout tables.
    for (const r of await ctx.db.query("exerciseLog").withIndex("by_user_key_date", (q) => q.eq("userId", userId)).collect())
      await ctx.db.delete(r._id);
    for (const r of await ctx.db.query("exerciseNames").withIndex("by_user_key", (q) => q.eq("userId", userId)).collect())
      await ctx.db.delete(r._id);
    for (const r of await ctx.db.query("sessionStats").withIndex("by_user_date", (q) => q.eq("userId", userId)).collect())
      await ctx.db.delete(r._id);
    for (const r of await ctx.db.query("exercisePrefs").withIndex("by_user_key", (q) => q.eq("userId", userId)).collect())
      await ctx.db.delete(r._id);
    for (const table of ["profiles", "workoutTemplates", "weekPlans"] as const) {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect();
      for (const r of rows) await ctx.db.delete(r._id);
    }
    const prof = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    for (const p of prof) await ctx.db.delete(p._id);
    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .collect();
    for (const s of sessions) {
      const tokens = await ctx.db
        .query("authRefreshTokens")
        .withIndex("sessionId", (q) => q.eq("sessionId", s._id))
        .collect();
      for (const t of tokens) await ctx.db.delete(t._id);
      await ctx.db.delete(s._id);
    }
    const accounts = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect();
    for (const a of accounts) await ctx.db.delete(a._id);
    await ctx.db.delete(userId);
  },
});
