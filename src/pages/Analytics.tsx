import { useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { BarChart, ShareRows } from "../components/BarChart";
import { Segmented } from "../components/Controls";
import { LineChart, trend, type Pt } from "../components/LineChart";
import { useProfile } from "../lib/data";
import { addDays, daysBetween, fromISO, shortDate, todayISO, WEEKDAYS } from "../lib/date";
import { fmtInt, kgTo, round, wUnit, type Units } from "../lib/units";

type Summary = NonNullable<typeof api.analytics.summary._returnType>;
type Range = "90" | "365" | "all";

const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(d)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const ago = (d: string, today: string) => {
  const n = daysBetween(d, today);
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return `${Math.round(n / 30.4)} months ago`;
};
const kfmt = (n: number) => (n >= 10000 ? `${round(n / 1000, 0)}k` : n >= 1000 ? `${round(n / 1000, 1)}k` : fmtInt(n));

export function Analytics() {
  const today = todayISO();
  const profile = useProfile();
  const u = profile.units;
  const s = useQuery(api.analytics.summary, { today });

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Analytics</h1>
          <div className="page-sub">From your own logs · nothing estimated without saying so</div>
        </div>
      </header>
      {s === undefined ? (
        <div className="col">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 160, margin: "0 var(--gutter)" }} />)}
        </div>
      ) : s === null ? null : (
        <Body s={s} u={u} today={today} />
      )}
    </>
  );
}

function Body({ s, u, today }: { s: Summary; u: Units; today: string }) {
  const weight = useWeight(s, u, today);
  const nothing = !weight && !s.training && !s.strength && !s.nutrition;
  if (nothing)
    return (
      <div className="col">
        <section className="section">
          <div className="rows">
            <div className="empty-line">
              Not enough data yet. Insights appear on their own: weight after {s.thresholds.weightMin} weigh-ins over two weeks,
              training after {s.thresholds.sessionsMin} finished sessions, food after {s.thresholds.foodDaysMin} full days logged in the last four weeks.
            </div>
          </div>
        </section>
      </div>
    );
  return (
    <div className="cols even">
      <div className="col">
        {weight && <WeightSection w={weight} u={u} today={today} goalKg={s.goalWeightKg} />}
        {s.nutrition && <NutritionSection n={s.nutrition} u={u} />}
        {s.training && <TrainingSection t={s.training} u={u} today={today} />}
      </div>
      <div className="col">
        {s.strength && <StrengthSection st={s.strength} u={u} today={today} />}
        <Method s={s} />
      </div>
    </div>
  );
}

/* ───────── Weight ───────── */
function useWeight(s: Summary, u: Units, today: string) {
  return useMemo(() => {
    const T = s.thresholds;
    const pts: Pt[] = s.weights.map(([date, kg]) => ({ date, value: kgTo(u, kg) }));
    if (pts.length < T.weightMin || daysBetween(pts[0].date, pts[pts.length - 1].date) < T.weightSpanDays) return null;
    const tr = trend(pts);
    const at = (d: string) => {
      let v: number | undefined;
      for (const p of tr) {
        if (p.date > d) break;
        v = p.value;
      }
      return v;
    };
    const last = pts[pts.length - 1];
    const now = tr[tr.length - 1].value;
    // Rate over a window: trend change from the first weigh-in in the window to the latest, per week.
    const rate = (days: number, minN: number, minSpan: number) => {
      const from = addDays(today, -days);
      const win = pts.filter((p) => p.date >= from);
      if (win.length < minN) return null;
      const span = daysBetween(win[0].date, win[win.length - 1].date);
      if (span < minSpan) return null;
      const a = at(win[0].date)!;
      const b = at(win[win.length - 1].date)!;
      return { perWeek: ((b - a) / span) * 7, total: b - a, n: win.length, span };
    };
    const r30 = rate(30, 4, 14);
    const r90 = rate(90, 6, 45);
    const last7 = pts.filter((p) => p.date >= addDays(today, -6));
    const avg7 = last7.length >= 3 ? last7.reduce((a, p) => a + p.value, 0) / last7.length : null;
    let lo = pts[0], hi = pts[0];
    for (const p of pts) {
      if (p.value < lo.value) lo = p;
      if (p.value > hi.value) hi = p;
    }
    return { pts, now, last, r30, r90, avg7, lo, hi, first: pts[0], firstTrend: tr[0].value };
  }, [s, u, today]);
}

function WeightSection({ w, u, today, goalKg }: { w: NonNullable<ReturnType<typeof useWeight>>; u: Units; today: string; goalKg: number | null }) {
  const [range, setRange] = useState<Range>("90");
  const wu = wUnit(u);
  const from = range === "all" ? w.first.date : addDays(today, -(Number(range) - 1));
  const pts = w.pts.filter((p) => p.date >= from);
  const goal = goalKg !== null ? kgTo(u, goalKg) : undefined;
  const stale = daysBetween(w.last.date, today) > 14;
  const rateCell = (r: typeof w.r30, lbl: string) => (
    <div>
      <div className="k">{lbl}</div>
      <div className="v num">{r ? signed(r.perWeek, 2) : "–"}<span className="u">{wu}/wk</span></div>
    </div>
  );
  return (
    <section className="section" aria-label="Weight trend">
      <div className="section-head">
        <h2 className="section-title">Weight</h2>
        <Segmented value={range} onChange={setRange} label="Weight range" options={[{ value: "90", label: "90D" }, { value: "365", label: "1Y" }, { value: "all", label: "All" }]} />
      </div>
      <div className="panel">
        <div className="stats">
          <div><div className="k">Trend</div><div className="v num">{w.now.toFixed(1)}<span className="u">{wu}</span></div></div>
          {rateCell(w.r30, "30-day rate")}
          {rateCell(w.r90, "90-day rate")}
        </div>
        {pts.length > 1 ? (
          <div className="chart-wrap" style={{ padding: "14px 12px 4px" }}>
            <LineChart key={range + u} points={pts} from={from} to={today} height={170} goal={goal} format={(v) => v.toFixed(1)} />
          </div>
        ) : (
          <div className="empty-line">No weigh-ins in this range.</div>
        )}
        <div className="rows">
          {w.avg7 !== null && (
            <div className="row-item"><span className="row-main small muted">7-day average</span><span className="row-value num">{w.avg7.toFixed(1)}<span className="u">{wu}</span></span></div>
          )}
          <div className="row-item">
            <span className="row-main small muted">All-time low <span className="faint num">· {shortDate(w.lo.date)}</span></span>
            <span className="row-value num">{w.lo.value.toFixed(1)}<span className="u">{wu}</span></span>
          </div>
          <div className="row-item">
            <span className="row-main small muted">All-time high <span className="faint num">· {shortDate(w.hi.date)}</span></span>
            <span className="row-value num">{w.hi.value.toFixed(1)}<span className="u">{wu}</span></span>
          </div>
          <div className="row-item">
            <span className="row-main small muted">Since {shortDate(w.first.date)}</span>
            <span className="row-value num">{signed(w.now - w.firstTrend)}<span className="u">{wu} trend</span></span>
          </div>
        </div>
      </div>
      <p className="foot-note">
        {plural(w.pts.length, "weigh-in")}. Rates use the smoothed trend{!w.r30 ? "; the 30-day rate needs 4 weigh-ins over 2+ weeks in the last 30 days" : ""}
        {!w.r90 ? `${!w.r30 ? "," : ";"} the 90-day rate needs 6 over 6+ weeks` : ""}.
        {stale ? ` Last weigh-in ${ago(w.last.date, today)}.` : ""}
      </p>
    </section>
  );
}

/* ───────── Training ───────── */
function TrainingSection({ t, u, today }: { t: NonNullable<Summary["training"]>; u: Units; today: string }) {
  const [metric, setMetric] = useState<"volume" | "sets" | "sessions">("volume");
  const wu = wUnit(u);
  const end = t.current ? "" : ` to ${shortDate(t.anchor)}`;
  return (
    <section className="section" aria-label="Training">
      <div className="section-head">
        <h2 className="section-title">Training</h2>
        <span className="section-meta">{t.current ? `Last session ${ago(t.last, today)}` : `Last session ${shortDate(t.last)}`}</span>
      </div>
      <div className="panel">
        <div className="stats">
          <div><div className="k">Per week</div><div className="v num">{t.perWeek.toFixed(1)}<span className="u">sessions</span></div></div>
          <div><div className="k">Week streak</div><div className="v num">{t.streakWeeks}<span className="u">best {t.longestStreakWeeks}</span></div></div>
          <div><div className="k">All time</div><div className="v num">{fmtInt(t.total)}<span className="u">sessions</span></div></div>
        </div>
        {t.weeks && (
          <div style={{ padding: "12px 16px 4px" }}>
            <div className="hstack" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <span className="xs muted">{`12 weeks${end}`}</span>
              <Segmented value={metric} onChange={setMetric} label="Weekly metric" options={[{ value: "volume", label: "Volume" }, { value: "sets", label: "Sets" }, { value: "sessions", label: "Sessions" }]} />
            </div>
            <BarChart
              label={`Weekly ${metric}`}
              highlightLast={t.current}
              items={t.weeks.map((w) => ({
                label: fromISO(w.week).getDate() <= 7 ? fromISO(w.week).toLocaleDateString(undefined, { month: "short" }) : "",
                title: `Week of ${shortDate(w.week)}`,
                value: metric === "volume" ? kgTo(u, w.volumeKg) : metric === "sets" ? w.sets : w.sessions,
              }))}
              format={(v) => (metric === "volume" ? `${kfmt(v)} ${wu}` : String(Math.round(v)))}
            />
          </div>
        )}
      </div>
      <p className="foot-note">
        Per week averages the last {plural(t.windowWeeks, "week")}{end}. Volume = weight × reps over completed sets.
      </p>

      {t.muscles && (
        <>
          <div className="section-head" style={{ marginTop: 8 }}>
            <h3 className="section-title">Sets per muscle group</h3>
            <span className="section-meta">{t.muscles.days === 28 ? "4 weeks" : "12 weeks"}{t.current ? "" : ` to ${shortDate(t.muscles.to)}`}</span>
          </div>
          <div className="panel" style={{ padding: "10px 0" }}>
            <ShareRows items={t.muscles.groups.map((g) => ({ label: g.group, value: g.perWeek, sub: "/wk" }))} format={(v) => v.toFixed(1)} />
          </div>
          <p className="foot-note">Groups come from exercise names (e.g. “Lateral Raise” → Shoulders); unmatched names count as Other.</p>
        </>
      )}

      {t.weekday && (
        <>
          <div className="section-head" style={{ marginTop: 8 }}><h3 className="section-title">Training days</h3><span className="section-meta">all time</span></div>
          <div className="panel" style={{ padding: "12px 16px 8px" }}>
            <BarChart label="Sessions by weekday" height={72} items={t.weekday.map((n, i) => ({ label: WEEKDAYS[i].slice(0, 2), title: WEEKDAYS[i], value: n }))} format={(v) => `${Math.round(v)}`} />
          </div>
        </>
      )}

      {t.templates && (
        <>
          <div className="section-head" style={{ marginTop: 8 }}><h3 className="section-title">By workout</h3><span className="section-meta">12 weeks{end}</span></div>
          <div className="panel">
            <div className="rows">
              {t.templates.map((x) => (
                <div key={x.title} className="row-item">
                  <span className="row-main">
                    <div className="row-title">{x.title}</div>
                    <div className="row-sub num">{plural(x.sessions, "session")} · {round(x.sets / x.sessions, 1)} sets avg</div>
                  </span>
                  <span className="row-value num small">{kfmt(kgTo(u, x.volumeKg / x.sessions))}<span className="u">{wu}/session</span></span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/* ───────── Strength ───────── */
function StrengthSection({ st, u, today }: { st: NonNullable<Summary["strength"]>; u: Units; today: string }) {
  const wu = wUnit(u);
  const w = (kg: number) => round(kgTo(u, kg), 1);
  return (
    <section className="section" aria-label="Strength">
      <div className="section-head"><h2 className="section-title">Strength · estimated 1RM</h2><span className="section-meta">top lifts</span></div>
      <div className="vstack" style={{ gap: 12 }}>
        {st.lifts.map((l) => (
          <div key={l.name} className="panel">
            <div className="lift-head">
              <div style={{ minWidth: 0 }}>
                <div className="row-title">{l.name}</div>
                <div className="row-sub num">
                  Best {w(l.best.e)} {wu} · {w(l.best.w)} × {l.best.r} on {shortDate(l.best.d)}
                </div>
              </div>
              <div className="lift-now">
                <div className="num lift-v">{w(l.latest.e)}<span className="u">{wu}</span></div>
                <div className={`xs num ${l.change90 !== null && l.change90 > 0 ? "accent" : "faint"}`}>
                  {l.change90 !== null ? `${signed(kgTo(u, l.change90))} in 90d` : plural(l.sessions, "session")}
                </div>
              </div>
            </div>
            <div style={{ padding: "4px 12px 8px" }}>
              <LineChart
                points={l.series.map((p) => ({ date: p.d, value: kgTo(u, p.e) }))}
                from={l.series[0].d}
                to={l.series[l.series.length - 1].d}
                height={96}
                showTrend={false}
                format={(v) => String(Math.round(v))}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="section-head" style={{ marginTop: 16 }}><h3 className="section-title">Recent PRs</h3><span className="section-meta">30 days</span></div>
      <div className="rows">
        {st.recentPRs.length ? (
          st.recentPRs.map((p) => (
            <div key={p.name + p.date} className="row-item">
              <span className="row-time row-date">{shortDate(p.date)}</span>
              <span className="row-main"><div className="row-title">{p.name}</div><div className="row-sub num">{w(p.w)} × {p.r} · was {w(p.prev)}</div></span>
              <span className="row-value num">{w(p.e)}<span className="u">{wu}</span></span>
            </div>
          ))
        ) : (
          <div className="empty-line">{st.sessions30 ? "No new e1RM bests in the last 30 days." : `No sessions in the last 30 days (last ${ago(st.lifts.reduce((a, l) => (l.latest.d > a ? l.latest.d : a), ""), today)}).`}</div>
        )}
      </div>
      <p className="foot-note">e1RM = Epley (weight × (1 + reps/30)) on each session's best set. Lifts need {"≥ 4"} sessions; a PR needs 3 earlier sessions of that lift.</p>
    </section>
  );
}

/* ───────── Nutrition ───────── */
function NutritionSection({ n, u }: { n: NonNullable<Summary["nutrition"]>; u: Units }) {
  const pct = (a: number) => `${Math.round((a / n.days) * 100)}%`;
  return (
    <section className="section" aria-label="Food">
      <div className="section-head"><h2 className="section-title">Food · last 28 days</h2><span className="section-meta num">{n.days} full days</span></div>
      <div className="panel">
        <div className="stats">
          <div><div className="k">Avg intake</div><div className="v num">{fmtInt(n.avgKcal)}<span className="u">kcal</span></div></div>
          <div><div className="k">Goal</div><div className="v num">{fmtInt(n.goal)}<span className="u">kcal</span></div></div>
          <div><div className="k">Within ±10%</div><div className="v num">{pct(n.within)}<span className="u">of days</span></div></div>
        </div>
        <div className="rows">
          <div className="row-item"><span className="row-main small muted">Under / within / over goal</span><span className="row-value num small">{n.under} / {n.within} / {n.over} days</span></div>
          {n.protein && (
            <div className="row-item">
              <span className="row-main small muted">Protein avg · days at target</span>
              <span className="row-value num small">{n.protein.avg} g of {n.protein.target} g · {n.protein.hit}/{n.protein.days}</span>
            </div>
          )}
          {n.maintenance && (
            <div className="row-item">
              <span className="row-main"><div className="small muted">Estimated maintenance</div><div className="row-sub num">intake vs trend {signed(kgTo(u, n.maintenance.trendKgPerWeek), 2)} {wUnit(u)}/wk</div></span>
              <span className="row-value num">≈ {fmtInt(n.maintenance.kcal)}<span className="u">kcal</span></span>
            </div>
          )}
          {n.correlation && (
            <div className="row-item">
              <span className="row-main"><div className="small muted">Weekly intake vs weight change</div><div className="row-sub num">{n.correlation.weeks} weeks · r = {n.correlation.r.toFixed(2)}</div></span>
              <span className="row-value small">{Math.abs(n.correlation.r) < 0.3 ? "No clear link yet" : n.correlation.r > 0 ? "More food, more gain" : "Unexpected inverse"}</span>
            </div>
          )}
        </div>
      </div>
      <p className="foot-note">
        Days under 800 kcal are treated as incomplete and left out{n.partialDays ? ` (${plural(n.partialDays, "day")})` : ""}; today is excluded.
        {n.maintenance ? " Maintenance ≈ average intake − trend change × 7,700 kcal/kg." : ""}
      </p>
    </section>
  );
}

function Method({ s }: { s: Summary }) {
  const T = s.thresholds;
  const hidden = [
    !s.nutrition && `Food insights appear after ${T.foodDaysMin} full days (≥ ${T.foodDayKcal} kcal) logged in the last 28.`,
    s.nutrition && !s.nutrition.maintenance && `Maintenance estimate needs ${T.balanceFoodDays} full food days and ${T.balanceWeighIns} weigh-ins in the last 28 days.`,
    s.nutrition && !s.nutrition.correlation && `Intake-vs-weight correlation needs ${T.corrWeeks} weeks with 4+ full food days and 2+ weigh-ins.`,
    !s.training && `Training insights appear after ${T.sessionsMin} finished sessions.`,
  ].filter(Boolean) as string[];
  if (!hidden.length) return null;
  return (
    <section className="section" aria-label="Not shown yet">
      <div className="section-head"><h3 className="section-title">Not shown yet</h3></div>
      <div className="rows">{hidden.map((h) => <div key={h} className="empty-line" style={{ padding: "10px var(--gutter)", fontSize: 13 }}>{h}</div>)}</div>
    </section>
  );
}
