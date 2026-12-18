import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import App from "./App";
import "./styles.css";

// Built by the deploy script with VITE_CONVEX_URL; fall back to deriving the
// .convex.cloud URL when served from <deployment>.convex.site.
const url =
  (import.meta.env.VITE_CONVEX_URL as string | undefined) ||
  window.location.origin.replace(/\.convex\.site$/, ".convex.cloud");
const convex = new ConvexReactClient(url);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConvexAuthProvider client={convex}>
      <App />
    </ConvexAuthProvider>
  </StrictMode>,
);
