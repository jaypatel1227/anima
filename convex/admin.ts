import { internalMutation } from "./_generated/server";
import { TEST_EMAIL } from "./lib";
import { v } from "convex/values";

/**
 * Deletes throwaway accounts created by the test scripts
 * (e2e+…, demo+…, live-check+… @example.com) and all their data, whatever
 * provider they used. Script users made by testing:createTestSession have no
 * authAccounts row at all.
 * Internal: only callable with deploy credentials, e.g.
 *   npx convex run --prod admin:purgeTestAccounts
 */
export const purgeTestAccounts = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const users = await ctx.db.query("users").collect();
    const targets = users.filter((u) => TEST_EMAIL.test(u.email ?? ""));
    if (dryRun) return targets.map((u) => u.email);
    for (const u of targets) {
      const userId = u._id;
      for (const table of ["foodEntries", "weights", "workouts"] as const) {
        const rows = await ctx.db.query(table).withIndex("by_user_date", (q) => q.eq("userId", userId)).collect();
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
      for (const table of ["workoutTemplates", "weekPlans"] as const)
        for (const r of await ctx.db.query(table).withIndex("by_user", (q) => q.eq("userId", userId)).collect())
          await ctx.db.delete(r._id);
      for (const p of await ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", userId)).collect())
        await ctx.db.delete(p._id);
      for (const s of await ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).collect()) {
        for (const t of await ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", s._id)).collect())
          await ctx.db.delete(t._id);
        await ctx.db.delete(s._id);
      }
      for (const a of await ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId)).collect())
        await ctx.db.delete(a._id);
      await ctx.db.delete(userId);
    }
    return targets.map((u) => u.email);
  },
});
