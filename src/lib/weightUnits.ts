import { useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Units } from "./units";

/** Weight-picker unit per exercise. Stored kg everywhere; this is display/stepping only. */
export type WU = "lb" | "kg";
export const KG_PER_LB = 0.45359237;

export const toUnit = (kg: number, u: WU) => (u === "lb" ? kg / KG_PER_LB : kg);
export const fromUnit = (v: number, u: WU) => (u === "lb" ? v * KG_PER_LB : v);
export const other = (u: WU): WU => (u === "lb" ? "kg" : "lb");

/** Exact display: up to 2 decimals, trailing zeros trimmed (132.5, 61.25, 60). */
export function fmtExact(v: number) {
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}
/** Secondary (converted) readout: 1 decimal, trimmed. */
export function fmtApprox(v: number) {
  return String(Math.round(v * 10) / 10);
}
/** "132.5 lb" in the given unit for a stored kg value. */
export const fmtIn = (kg: number, u: WU) => `${fmtExact(toUnit(kg, u))} ${u}`;

/**
 * Ruler stops in a unit. lb: 2.5 below 40, 5 from 40 up (to 800).
 * kg: 1.25 below 20, 2.5 from 20 up (to 400). Labels every 4 stops land on
 * round numbers in both: lb 0,10,20,30,40,60,80…; kg 0,5,10,15,20,30,40….
 */
const cache = new Map<WU, number[]>();
export function stops(u: WU): number[] {
  const hit = cache.get(u);
  if (hit) return hit;
  const [small, split, big, max] = u === "lb" ? [2.5, 40, 5, 800] : [1.25, 20, 2.5, 400];
  const out: number[] = [];
  for (let i = 0; i * small < split; i++) out.push(Math.round(i * small * 100) / 100);
  for (let v = split; v <= max + 1e-9; v += big) out.push(Math.round(v * 100) / 100);
  cache.set(u, out);
  return out;
}
export function nearestStop(xs: number[], v: number) {
  let lo = 0, hi = xs.length - 1;
  if (v <= xs[0]) return 0;
  if (v >= xs[hi]) return hi;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (xs[m] <= v) lo = m;
    else hi = m;
  }
  return v - xs[lo] <= xs[hi] - v ? lo : hi;
}
/** Index of the next stop strictly above (dir 1) / below (dir -1) v. */
export function stepFrom(xs: number[], v: number, dir: 1 | -1) {
  const eps = 1e-6;
  if (dir > 0) {
    const i = xs.findIndex((x) => x > v + eps);
    return i === -1 ? xs.length - 1 : i;
  }
  for (let i = xs.length - 1; i >= 0; i--) if (xs[i] < v - eps) return i;
  return 0;
}

const LS = "anima.weightUnits";
const readLocal = (): Record<string, WU> => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? "{}");
  } catch {
    return {};
  }
};

/**
 * Per-exercise unit: server prefs (synced across devices) with a localStorage
 * cache for instant first paint; default follows the profile's units.
 */
export function useWeightUnits(profileUnits: Units) {
  const server = useQuery(api.exercisePrefs.list, {});
  const save = useMutation(api.exercisePrefs.setUnit);
  const [local, setLocal] = useState<Record<string, WU>>(readLocal);
  useEffect(() => {
    if (!server) return;
    setLocal((l) => {
      const next = { ...l, ...server };
      try {
        localStorage.setItem(LS, JSON.stringify(next));
      } catch {
        /* storage full / private mode */
      }
      return next;
    });
  }, [server]);
  const fallback: WU = profileUnits === "metric" ? "kg" : "lb";
  const unitFor = useCallback((name: string): WU => local[name.trim().toLowerCase()] ?? fallback, [local, fallback]);
  const setUnit = useCallback(
    (name: string, u: WU) => {
      const key = name.trim().toLowerCase();
      setLocal((l) => {
        const next = { ...l, [key]: u };
        try {
          localStorage.setItem(LS, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
      if (key) void save({ name: key, unit: u });
    },
    [save],
  );
  return { unitFor, setUnit };
}
