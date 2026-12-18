// Deletes one throwaway test account (and all its data) by minting a test
// session for it and calling users:deleteAccount.
//   EMAIL=e2e+123@example.com [CONVEX_URL=https://<dep>.convex.cloud] node scripts/delete-test-user.mjs
// (Bulk: npx convex run [--prod] admin:purgeTestAccounts.)
import { ConvexHttpClient } from "convex/browser";
import { anyApi as api } from "convex/server";
import { createTestSession, devUrl } from "./test-session.mjs";
const url = process.env.CONVEX_URL || devUrl();
const c = new ConvexHttpClient(url);
c.setAuth(createTestSession(url, process.env.EMAIL).token);
await c.mutation(api.users.deleteAccount, {});
console.log("deleted", process.env.EMAIL);
