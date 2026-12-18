export type Units = "imperial" | "metric";
const LB = 2.2046226218;
const MI = 0.621371192;

export const wUnit = (u: Units) => (u === "imperial" ? "lb" : "kg");
export const dUnit = (u: Units) => (u === "imperial" ? "mi" : "km");

export function kgTo(u: Units, kg: number) {
  return u === "imperial" ? kg * LB : kg;
}
export function toKg(u: Units, v: number) {
  return u === "imperial" ? v / LB : v;
}
export function kmTo(u: Units, km: number) {
  return u === "imperial" ? km * MI : km;
}
export function toKm(u: Units, v: number) {
  return u === "imperial" ? v / MI : v;
}
export function fmtW(u: Units, kg: number, digits = 1) {
  const v = kgTo(u, kg);
  return round(v, digits).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function round(n: number, d = 0) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
export function fmtInt(n: number) {
  return Math.round(n).toLocaleString();
}
export function parseNum(s: string): number | undefined {
  if (s.trim() === "") return undefined;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}
