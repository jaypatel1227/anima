import { httpRouter } from "convex/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { components } from "./_generated/api";
import { auth } from "./auth";

const http = httpRouter();

// Convex Auth: /.well-known/openid-configuration, /.well-known/jwks.json,
// /api/auth/*. Registered first; exact/prefix app routes win over the
// static catch-all below.
auth.addHttpRoutes(http);

// Serve the built PWA (dist/) from the static-hosting component at the root,
// with SPA fallback to index.html.
registerStaticRoutes(http, components.staticHosting);

export default http;
