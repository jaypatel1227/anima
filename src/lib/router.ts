import { useSyncExternalStore } from "react";

export type Route = "today" | "food" | "weight" | "workouts" | "analytics" | "settings";
const ROUTES: Route[] = ["today", "food", "weight", "workouts", "analytics", "settings"];

function read(): Route {
  const seg = window.location.pathname.replace(/^\/+/, "").split("/")[0] as Route;
  return ROUTES.includes(seg) ? seg : "today";
}
const listeners = new Set<() => void>();
window.addEventListener("popstate", () => listeners.forEach((l) => l()));

export function navigate(r: Route) {
  const path = r === "today" ? "/" : `/${r}`;
  if (window.location.pathname !== path) {
    window.history.pushState({}, "", path);
    listeners.forEach((l) => l());
  }
  window.scrollTo({ top: 0 });
}
export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
  );
}
