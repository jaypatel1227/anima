import { useEffect } from "react";

/** Two visual scenes: "ambient" (Today + sign-in: breathing background) and
 *  "focus" (every workflow screen: static dark base, animation stopped).
 *  Open sheets also force focus via a counter so nested sheets behave. */
export type Scene = "ambient" | "focus";

let sheets = 0;
const root = () => document.documentElement;

export function useScene(scene: Scene) {
  useEffect(() => {
    root().dataset.scene = scene;
  }, [scene]);
}

export function useSheetFocus(open: boolean) {
  useEffect(() => {
    if (!open) return;
    sheets++;
    root().dataset.sheet = "open";
    return () => {
      sheets = Math.max(0, sheets - 1);
      if (!sheets) delete root().dataset.sheet;
    };
  }, [open]);
}
