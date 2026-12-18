import { getAuthUserId } from "@convex-dev/auth/server";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { ConvexError } from "convex/values";

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Not signed in");
  return userId;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function checkDate(date: string) {
  if (!DATE_RE.test(date)) throw new ConvexError("Invalid date");
}

export function checkNum(n: number | undefined, label: string, max = 100000) {
  if (n === undefined) return;
  if (!Number.isFinite(n) || n < 0 || n > max)
    throw new ConvexError(`Invalid ${label}`);
}

export function clean(s: string, max = 120) {
  const t = s.trim().slice(0, max);
  if (!t) throw new ConvexError("Name is required");
  return t;
}

/** Like clean() but allows an empty result (unnamed quick adds). */
export function cleanOptional(s: string | undefined, max = 120) {
  return (s ?? "").trim().slice(0, max);
}

/** Monday-first weekday index (0 = Mon … 6 = Sun) for a YYYY-MM-DD date. */
export function weekdayIndex(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Throwaway accounts made by the test scripts (purged by admin:purgeTestAccounts). */
export const TEST_EMAIL = /^(e2e|demo|live-check)\+\d+@example\.com$/;
