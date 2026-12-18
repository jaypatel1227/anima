import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { Check, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { Segmented } from "../components/Controls";
import { LineChart } from "../components/LineChart";
import { Sheet } from "../components/Sheet";
import { TemplateEditor } from "../components/TemplateEditor";
import { WorkoutEditor } from "../components/WorkoutEditor";
import { useProfile } from "../lib/data";
import { addDays, shortDate, todayISO, WEEKDAYS, WEEKDAYS_LONG, weekdayIndex } from "../lib/date";
import { useWide } from "../lib/media";
import { useApp } from "../lib/state";
import { dUnit, fmtInt, kgTo, kmTo, round, wUnit } from "../lib/units";

type View = "plan" | "history" | "progress";
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function Workouts() {
  const profile = useProfile();
  const u = profile.units;
  const wide = useWide();
  const { toast } = useApp();
  // History loads 20 sessions at a time; the 7-day stats read just that window.
  const { results: history, status: histStatus, loadMore } = usePaginatedQuery(api.workouts.historyPage, {}, { initialNumItems: 20 });
  const recent = useQuery(api.workouts.since, { from: addDays(todayISO(), -6) });
  const names = useQuery(api.workouts.exerciseNames);
  const templates = useQuery(api.templates.list);
  const plan = useQuery(api.templates.plan);
  const setDay = useMutation(api.templates.setDay);
  const [view, setView] = useState<View>("plan");
  const [session, setSession] = useState<Id<"workouts"> | "new" | null>(null);
  const [tplOpen, setTplOpen] = useState<Doc<"workoutTemplates"> | "new" | null>(null);
  const [dayPick, setDayPick] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const strengthNames = (names ?? []).filter((n) => n.kind === "strength");
  const exName = picked ?? strengthNames[0]?.name ?? null;
  const progress = useQuery(api.workouts.progress, exName ? { name: exName } : "skip");
  const todayIdx = weekdayIndex(todayISO());
  const byId = new Map((templates ?? []).map((t) => [t._id, t]));
  const week = plan ?? [null, null, null, null, null, null, null];

  const weekStats = useMemo(() => {
    const from = addDays(todayISO(), -6);
    const wk = (recent ?? []).filter((w) => w.date >= from);
    const done = (e: Doc<"workouts">["exercises"][number]) => (e.sets ?? []).filter((s) => s.done !== false);
    const sets = wk.reduce((s, w) => s + w.exercises.reduce((a, e) => a + done(e).length, 0), 0);
    const vol = wk.reduce((s, w) => s + w.exercises.reduce((a, e) => a + done(e).reduce((b, x) => b + x.reps * x.weightKg, 0), 0), 0);
    return { sessions: wk.length, sets, vol, kcal: wk.reduce((s, w) => s + w.burned, 0) };
  }, [recent]);
  const pr = progress && progress.length ? progress.reduce((a, b) => (b.e1rmKg > a.e1rmKg ? b : a)) : null;

  const thisWeek = (
    <section className="section" aria-label="Weekly plan">
      <div className="section-head"><h2 className="section-title">Weekly plan</h2><span className="section-meta">Tap a day to change it</span></div>
      <div className="rows">
        {WEEKDAYS.map((d, i) => {
          const t = week[i] ? byId.get(week[i]!) : undefined;
          return (
            <button key={d} className={`row-item${i === todayIdx ? " is-today" : ""}`} style={{ minHeight: 58 }} onClick={() => setDayPick(i)} aria-label={`${WEEKDAYS_LONG[i]}: ${t ? t.name : "rest"}`}>
              <span className="row-time" style={i === todayIdx ? { color: "var(--text)", fontWeight: 600 } : undefined}>{d}</span>
              <span className="row-main">
                <div className={`row-title${t ? "" : " dim"}`}>{t ? t.name : "Rest"}</div>
                {t && <div className="row-sub">{plural(t.exercises.length, "exercise")}</div>}
              </span>
              {i === todayIdx && <span className="today-tag">Today</span>}
              <ChevronRight size={16} className="row-chevron" />
            </button>
          );
        })}
      </div>
    </section>
  );

  const templateList = (
    <section className="section" aria-label="Templates">
      <div className="section-head">
        <h2 className="section-title">Templates</h2>
        <button className="btn btn-ghost btn-sm" onClick={() => setTplOpen("new")}><Plus size={14} /> New template</button>
      </div>
      <div className="rows">
        {templates && templates.length === 0 && <div className="empty-line">No templates yet. Create one, then assign it to days of the week.</div>}
        {(templates ?? []).map((t) => {
          const days = week.flatMap((id, i) => (id === t._id ? [WEEKDAYS[i]] : []));
          return (
            <button key={t._id} className="row-item" onClick={() => setTplOpen(t)}>
              <span className="row-main">
                <div className="row-title">{t.name}</div>
                <div className="row-sub">{[plural(t.exercises.length, "exercise"), days.length ? days.join(", ") : "Not scheduled"].join(" · ")}</div>
              </span>
              <ChevronRight size={16} className="row-chevron" />
            </button>
          );
        })}
      </div>
    </section>
  );

  const stats = (
    <section className="section" aria-label="Last 7 days">
      <div className="section-head"><h2 className="section-title">Last 7 days</h2></div>
      <div className="panel"><div className="stats">
        <div><div className="k">Sessions</div><div className="v num">{weekStats.sessions}</div></div>
        <div><div className="k">Sets</div><div className="v num">{weekStats.sets}</div></div>
        <div><div className="k">Volume</div><div className="v num">{fmtInt(kgTo(u, weekStats.vol))}<span className="u">{wUnit(u)}</span></div></div>
        <div><div className="k">Burned</div><div className="v num">{fmtInt(weekStats.kcal)}<span className="u">kcal</span></div></div>
      </div></div>
    </section>
  );

  const progressSec = (
    <section className="section" aria-label="Progress">
      <div className="section-head">
        <h2 className="section-title">Progress · estimated 1RM</h2>
        {pr && <span className="section-meta num">Best {round(kgTo(u, pr.e1rmKg), 0)} {wUnit(u)}</span>}
      </div>
      {strengthNames.length === 0 ? (
        <div className="rows"><div className="empty-line">Log a strength exercise to see progress.</div></div>
      ) : (
        <>
          <div className="chips scroll" style={{ marginBottom: 12 }}>
            {strengthNames.slice(0, 16).map((n) => (
              <button key={n.name} className="chip" aria-pressed={n.name === exName} onClick={() => setPicked(n.name)}>{n.name}</button>
            ))}
          </div>
          {progress && progress.length > 1 ? (
            <div className="chart-wrap">
              <LineChart
                key={exName}
                points={progress.map((p) => ({ date: p.date, value: kgTo(u, p.e1rmKg) }))}
                from={progress[0].date}
                to={progress[progress.length - 1].date}
                height={160}
                showTrend={false}
                format={(v) => `${Math.round(v)}`}
              />
            </div>
          ) : progress ? (
            <div className="empty-line">Log {exName} again to see a trend.</div>
          ) : (
            <div className="pad"><div className="skeleton" style={{ height: 160 }} /></div>
          )}
          {progress && progress.length > 0 && (
            <div className="rows" style={{ marginTop: 12 }}>
              {[...progress].reverse().slice(0, 5).map((p, i) => (
                <div key={i} className="row-item" style={{ minHeight: 44 }}>
                  <span className="row-time row-date">{shortDate(p.date)}</span>
                  <span className="row-main small">
                    {p.bestWeightKg ? `${round(kgTo(u, p.bestWeightKg), 1)} ${wUnit(u)} × ${p.bestReps}` : `${p.bestReps} reps`}
                  </span>
                  <span className="row-value num small muted">{Math.round(kgTo(u, p.e1rmKg))}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );

  const historySec = (
    <section className="section" aria-label="History">
      <div className="section-head">
        <h2 className="section-title">History</h2>
        <span className="section-meta num">{histStatus === "Exhausted" ? plural(history.length, "session") : ""}</span>
      </div>
      <div className="rows">
        {histStatus === "Exhausted" && history.length === 0 && <div className="empty-line">No sessions yet.</div>}
        {history.map((w) => {
          const sets = w.exercises.reduce((a, e) => a + (e.sets ?? []).filter((s) => s.done !== false).length, 0);
          const cardio = w.exercises.filter((e) => e.kind === "cardio");
          const mins = cardio.reduce((a, e) => a + (e.durationMin ?? 0), 0);
          const dist = cardio.reduce((a, e) => a + (e.distanceKm ?? 0), 0);
          return (
            <button key={w._id} className="row-item" onClick={() => setSession(w._id)}>
              <span className="row-time row-date">{shortDate(w.date)}</span>
              <span className="row-main">
                <div className="row-title">
                  {w.status === "active" && <span className="status-dot" aria-label="In progress" />}
                  {w.title}
                </div>
                <div className="row-sub">{w.exercises.map((e) => e.name).join(", ")}</div>
              </span>
              <span className="row-value small muted num">
                {[sets ? `${sets} sets` : null, !sets && mins ? `${Math.round(mins)} min` : null, !sets && !mins && dist ? `${round(kmTo(u, dist), 1)} ${dUnit(u)}` : null].filter(Boolean).join("")}
              </span>
            </button>
          );
        })}
      </div>
      {(histStatus === "CanLoadMore" || histStatus === "LoadingMore") && (
        <div className="pad" style={{ marginTop: 8 }}>
          <button className="btn btn-ghost btn-sm" disabled={histStatus === "LoadingMore"} onClick={() => loadMore(20)}>
            {histStatus === "LoadingMore" ? "Loading…" : "Show more"}
          </button>
        </div>
      )}
    </section>
  );

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Workouts</h1>
          <div className="page-sub">{week[todayIdx] && byId.get(week[todayIdx]!) ? `Today: ${byId.get(week[todayIdx]!)!.name}` : "Today: rest"}</div>
        </div>
        <button className="btn btn-sm" onClick={() => setSession("new")}><Plus size={14} /> Log workout</button>
      </header>

      {wide ? (
        <div className="cols even">
          <div className="col">{thisWeek}{templateList}</div>
          <div className="col">{stats}{progressSec}{historySec}</div>
        </div>
      ) : (
        <div className="col">
          <div className="pad">
            <Segmented<View> value={view} onChange={(v) => { setView(v); window.scrollTo({ top: 0 }); }} block label="View" options={[{ value: "plan", label: "Plan" }, { value: "history", label: "History" }, { value: "progress", label: "Progress" }]} />
          </div>
          {view === "plan" && <>{thisWeek}{templateList}</>}
          {view === "history" && <>{stats}{historySec}</>}
          {view === "progress" && progressSec}
        </div>
      )}

      <Sheet open={dayPick !== null} onClose={() => setDayPick(null)} title={dayPick !== null ? WEEKDAYS_LONG[dayPick] : ""}>
        {dayPick !== null && (
          <div className="rows">
            {[...(templates ?? []).map((t) => ({ id: t._id as Id<"workoutTemplates"> | null, name: t.name, sub: plural(t.exercises.length, "exercise") })), { id: null, name: "Rest day", sub: "" }].map((o) => (
              <button
                key={o.id ?? "rest"}
                className="row-item"
                onClick={async () => {
                  await setDay({ day: dayPick, templateId: o.id });
                  toast(`${WEEKDAYS_LONG[dayPick]}: ${o.name}`);
                  setDayPick(null);
                }}
              >
                <span className="row-main">
                  <div className={`row-title${o.id ? "" : " dim"}`}>{o.name}</div>
                  {o.sub && <div className="row-sub">{o.sub}</div>}
                </span>
                {week[dayPick] === o.id && <Check size={16} className="accent" />}
              </button>
            ))}
            {templates && templates.length === 0 && <div className="empty-line">Create a template first.</div>}
          </div>
        )}
      </Sheet>
      <TemplateEditor open={tplOpen !== null} template={tplOpen === "new" ? null : tplOpen} plan={week} units={u} onClose={() => setTplOpen(null)} />
      <WorkoutEditor open={session !== null} workoutId={session === "new" ? null : session} units={u} onClose={() => setSession(null)} />
    </>
  );
}
