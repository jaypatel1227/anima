const pad = (n: number) => String(n).padStart(2, "0");

export function toISO(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function todayISO() {
  return toISO(new Date());
}
export function fromISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: string, n: number) {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
export function daysBetween(a: string, b: string) {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000);
}
export function relLabel(s: string) {
  const t = todayISO();
  if (s === t) return "Today";
  if (s === addDays(t, -1)) return "Yesterday";
  if (s === addDays(t, 1)) return "Tomorrow";
  return fromISO(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
export function longDate(s: string) {
  return fromISO(s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}
/** "Jun 8"; dates outside the current year get a short year ("May 8 ’23"). */
export function shortDate(s: string) {
  const d = fromISO(s);
  const md = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return d.getFullYear() === new Date().getFullYear() ? md : `${md} ’${String(d.getFullYear()).slice(2)}`;
}
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** Monday-first weekday index (0 = Mon … 6 = Sun). */
export function weekdayIndex(s: string) {
  return (fromISO(s).getDay() + 6) % 7;
}
/** "Tue, Oct 6" */
export function dayLabel(s: string) {
  return fromISO(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
