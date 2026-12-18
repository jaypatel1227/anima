import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import type { Units } from "./units";

export type Meal = "breakfast" | "lunch" | "dinner" | "snacks";
export const MEALS: { id: Meal; label: string }[] = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
  { id: "snacks", label: "Snack" },
];
export type FoodEntry = Doc<"foodEntries">;
export type Per100 = { kcal: number; protein?: number; carbs?: number; fat?: number };
export type FoodHit = {
  code: string;
  name: string;
  brand?: string;
  per100: Per100;
  servingG?: number;
  servingLabel?: string;
  image?: string;
};

export const DEFAULT_PROFILE = {
  calorieGoal: 2200,
  proteinG: 160,
  carbsG: 220,
  fatG: 70,
  units: "imperial" as Units,
  subtractExercise: false,
  goalWeightKg: undefined as number | undefined,
  trackProtein: true,
  trackCarbs: false,
  trackFat: false,
};

export type MacroKey = "protein" | "carbs" | "fat";
export type MacroDef = { key: MacroKey; label: string; short: string; target: number };
type ProfileLike = typeof DEFAULT_PROFILE;

/** The macros the user tracks, in display order (may be empty). */
export function enabledMacros(p: ProfileLike): MacroDef[] {
  const out: MacroDef[] = [];
  if (p.trackProtein) out.push({ key: "protein", label: "Protein", short: "P", target: p.proteinG });
  if (p.trackCarbs) out.push({ key: "carbs", label: "Carbs", short: "C", target: p.carbsG });
  if (p.trackFat) out.push({ key: "fat", label: "Fat", short: "F", target: p.fatG });
  return out;
}

/** Display name for an entry: unnamed quick adds read "Quick add". */
export const entryName = (e: { name: string }) => e.name.trim() || "Quick add";

export function clock(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function useProfile() {
  const p = useQuery(api.profile.get);
  return { ...DEFAULT_PROFILE, ...(p ?? {}), loaded: p !== undefined };
}

export function guessMeal(): Meal {
  const h = new Date().getHours();
  if (h < 10.5) return "breakfast";
  if (h < 15) return "lunch";
  if (h < 21) return "dinner";
  return "snacks";
}

export function scale(per100: Per100, grams: number) {
  const f = grams / 100;
  const r = (n?: number) => (n === undefined ? undefined : Math.round(n * f * 10) / 10);
  return { kcal: Math.round(per100.kcal * f), protein: r(per100.protein), carbs: r(per100.carbs), fat: r(per100.fat) };
}

export function sumDay(entries: FoodEntry[]) {
  return entries.reduce(
    (a, e) => ({
      kcal: a.kcal + e.kcal,
      protein: a.protein + (e.protein ?? 0),
      carbs: a.carbs + (e.carbs ?? 0),
      fat: a.fat + (e.fat ?? 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

/** "32 g protein · 40 g carbs" for the macros that are both tracked and present. */
export function macroLine(e: { protein?: number; carbs?: number; fat?: number }, macros: MacroDef[]) {
  return macros
    .filter((m) => e[m.key] !== undefined)
    .map((m) => `${Math.round(e[m.key]!)} g ${m.label.toLowerCase()}`)
    .join(" · ");
}
