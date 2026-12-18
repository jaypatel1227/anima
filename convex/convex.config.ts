import { defineApp } from "convex/server";
import staticHosting from "@convex-dev/static-hosting/convex.config";

// App-owned root routing: Convex Auth needs /.well-known/* and /api/auth/* at
// the site root, so the app keeps control of convex/http.ts and registers the
// static catch-all there (exact auth routes win over the catch-all).
const app = defineApp();
app.use(staticHosting);

export default app;
