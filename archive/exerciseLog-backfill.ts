/**
 * ARCHIVED — not part of the app. One-off derived-table backfill mutations
 * formerly in convex/exerciseLog.ts. They are not imported, built, typechecked
 * or deployed. Kept for reference; see archive/README.md.
 *
 * They relied on private helpers (logRows, nameKeys, bumpName, syncStats) in
 * convex/exerciseLog.ts; revive those as exports if you ever need this again.
 */
import { internalMutation } from "../convex/_generated/server";
import { v } from "convex/values";
import type { MutationCtx } from "../convex/_generated/server";
import type { Doc } from "../convex/_generated/dataModel";
import { logRows, nameKeys, bumpName, syncStats } from "../convex/exerciseLog";

type W = Doc<"workouts">;

/**
 * One-off backfill of the derived tables from existing sessions (run after the
 * deploy that introduced them; safe to re-run: rebuilds each session's rows).
 *   npx convex run [--prod] exerciseLog:backfill '{}'   (repeat with the returned cursor until done)
 */
export const backfill = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), reset: v.optional(v.boolean()) },
  handler: async (ctx, { cursor, reset }) => {
    if (reset && !cursor) {
      // Start from scratch: name counts are rebuilt from every session below.
      for (const r of await ctx.db.query("exerciseNames").take(4000)) await ctx.db.delete(r._id);
    }
    const page = await ctx.db.query("workouts").paginate({ cursor: cursor ?? null, numItems: 50 });
    for (const w of page.page) {
      for (const r of await ctx.db.query("exerciseLog").withIndex("by_workout", (q) => q.eq("workoutId", w._id)).collect())
        await ctx.db.delete(r._id);
      for (const r of logRows(w)) await ctx.db.insert("exerciseLog", r);
      await syncStats(ctx, w._id, w);
      if (reset) for (const [k, n] of nameKeys(w)) await bumpName(ctx, w.userId, k, n.name, n.kind, +1);
    }
    return { done: page.isDone, cursor: page.continueCursor, processed: page.page.length };
  },
});

/**
 * Backfill only the Analytics rows (sessionStats) from existing sessions.
 * Additive and idempotent (replaces each session's row); never touches the
 * source tables. Repeat with the returned cursor until done.
 *   npx convex run [--prod] exerciseLog:backfillStats '{}'
 */
export const backfillStats = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("workouts").paginate({ cursor: cursor ?? null, numItems: 100 });
    for (const w of page.page) await syncStats(ctx, w._id, w);
    return { done: page.isDone, cursor: page.continueCursor, processed: page.page.length };
  },
});
