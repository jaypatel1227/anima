import { convexAuth } from "@convex-dev/auth/server";
import Google from "@auth/core/providers/google";
import { PROFILE_DEFAULTS } from "../shared/profile";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Google sign-in only (no passwords stored anywhere).
 *
 * Env vars on each deployment: AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET (read by the
 * provider automatically), SITE_URL (where the callback sends the user back),
 * JWT_PRIVATE_KEY + JWKS (session tokens). Google redirects to
 * <CONVEX_SITE_URL>/api/auth/callback/google, served by convex/http.ts.
 *
 * Accounts are linked by verified email: a Google account whose verified email
 * matches an existing user with a verified email signs in as that user.
 */
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Google({
      profile(p) {
        const email = typeof p.email === "string" ? p.email.trim().toLowerCase() : undefined;
        const name = typeof p.name === "string" && p.name.trim() ? p.name.trim() : undefined;
        return {
          id: String(p.sub),
          ...(email ? { email } : {}),
          ...(name ? { name } : {}),
          ...(typeof p.picture === "string" ? { image: p.picture } : {}),
          // Only trust (and link by) the email when Google says it's verified.
          emailVerified: p.email_verified === true,
        };
      },
    }),
  ],
  callbacks: {
    // First sign-in: give the new user a settings row with the defaults.
    // (Name, email and picture from Google land on the `users` row itself.)
    async afterUserCreatedOrUpdated(ctx, args) {
      if (args.existingUserId) return;
      const db = (ctx as unknown as MutationCtx).db;
      const userId = args.userId as Id<"users">;
      const existing = await db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      if (!existing) await db.insert("profiles", { userId, ...PROFILE_DEFAULTS, updatedAt: Date.now() });
    },
  },
});
