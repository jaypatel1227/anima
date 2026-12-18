import { useSyncExternalStore } from "react";

/** True on desktop-width layouts (sidebar + multi-column). Matches styles.css. */
export function useWide(query = "(min-width: 960px)") {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
  );
}
