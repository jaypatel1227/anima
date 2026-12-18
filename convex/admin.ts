import { internalMutation } from "./_generated/server";
import { TEST_EMAIL } from "./lib";
import { v } from "convex/values";
import { deleteUserData } from "./users";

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
    for (const u of targets) await deleteUserData(ctx, u._id);
    return targets.map((u) => u.email);
  },
});
