// Test-only sessions for the scripts. Google is the only sign-in provider, so
// scripts get a session for a throwaway user (e2e+/demo+/live-check+<n>@example.com)
// from the internal `testing:createTestSession` action via the Convex CLI
// (deploy credentials; never callable from the app). Tokens are never printed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const devUrl = () => {
  try { return readFileSync(".env.local", "utf8").match(/VITE_CONVEX_URL=(\S+)/)?.[1]; } catch { return undefined; }
};

/** CLI flags that target the deployment behind `convexUrl` (dev = .env.local, else --prod). */
function runFlags(convexUrl) {
  if (process.env.CONVEX_DEPLOY_KEY) return [];
  return convexUrl && convexUrl.replace(/\/$/, "") !== (devUrl() ?? "").replace(/\/$/, "") ? ["--prod"] : [];
}

/** Creates (or reuses) a throwaway user and returns { userId, token, refreshToken }. */
export function createTestSession(convexUrl, email, name) {
  const out = execFileSync("npx", ["convex", "run", ...runFlags(convexUrl), "testing:createTestSession", JSON.stringify({ email, ...(name ? { name } : {}) })], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out.slice(out.indexOf("{")));
}

/**
 * Puts a session into a Playwright context's localStorage the way
 * ConvexAuthProvider stores it (keys namespaced by the client's Convex URL).
 */
export async function injectSession(context, convexUrl, { token, refreshToken }) {
  const ns = convexUrl.replace(/[^a-zA-Z0-9]/g, "");
  await context.addInitScript(([ns, token, refreshToken]) => {
    if (sessionStorage.getItem("__testSessionInjected")) return; // only on the first load
    sessionStorage.setItem("__testSessionInjected", "1");
    localStorage.setItem(`__convexAuthJWT_${ns}`, token);
    localStorage.setItem(`__convexAuthRefreshToken_${ns}`, refreshToken);
  }, [ns, token, refreshToken]);
}
