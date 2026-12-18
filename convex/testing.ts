import { internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { PROFILE_DEFAULTS } from "../shared/profile";
import { TEST_EMAIL } from "./lib";

/**
 * Test-only sign-in for the scripts (backend e2e, live check).
 * With Google as the only provider there is no way for a script to sign in, so
 * this mints a session for a throwaway user directly. Internal functions are
 * only callable with deploy credentials (`npx convex run [--prod] ...`), never
 * from the app, and only for the throwaway address pattern that
 * admin:purgeTestAccounts cleans up.
 */
export const upsertTestUser = internalMutation({
  args: { email: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, { email, name }) => {
    if (!TEST_EMAIL.test(email)) throw new ConvexError("Not a test address");
    const existing = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .unique();
    if (existing) return existing._id;
    const userId = await ctx.db.insert("users", { email, ...(name ? { name } : {}) });
    await ctx.db.insert("profiles", { userId, ...PROFILE_DEFAULTS, updatedAt: Date.now() });
    return userId;
  },
});

/** npx convex run testing:createTestSession '{"email":"e2e+123@example.com"}' */
export const createTestSession = internalAction({
  args: { email: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ userId: Id<"users">; token: string; refreshToken: string }> => {
    const userId: Id<"users"> = await ctx.runMutation(internal.testing.upsertTestUser, args);
    const r = (await ctx.runMutation(internal.auth.store, {
      args: { type: "signIn", userId, generateTokens: true },
    })) as unknown as { tokens: { token: string; refreshToken: string } | null };
    if (!r.tokens) throw new Error("No tokens generated");
    return { userId, token: r.tokens.token, refreshToken: r.tokens.refreshToken };
  },
});
