import { useMutation, useQuery } from "convex/react";
import { ChevronRight, Plus } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Mark } from "../components/Brand";
import { DateSwitch } from "../components/Controls";
import { EditEntrySheet, LogFoodSheet, QuickAddForm } from "../components/FoodSheets";
import { LineChart } from "../components/LineChart";
import { MacroRows } from "../components/Macros";
import { LogList } from "../components/MealList";
import { WorkoutEditor } from "../components/WorkoutEditor";
import { enabledMacros, sumDay, useProfile, type FoodEntry } from "../lib/data";
import { addDays, longDate, relLabel, todayISO, WEEKDAYS_LONG, weekdayIndex } from "../lib/date";
import { navigate } from "../lib/router";
import { useApp } from "../lib/state";
import { fmtW, kgTo, wUnit } from "../lib/units";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const setCount = (w: { exercises: { sets?: { done?: boolean }[] }[] }, onlyDone = true) =>
  w.exercises.reduce((a, e) => a + (e.sets ?? []).filter((s) => !onlyDone || s.done !== false).length, 0);

export function Today() {
  const { date, setDate } = useApp();
  const profile = useProfile();
  const macros = enabledMacros(profile);
  const entries = useQuery(api.food.byDate, { date });
  const workouts = useQuery(api.workouts.byDate, { date });
  const planned = useQuery(api.templates.forDate, { date });
  const weights = useQuery(api.weight.between, { from: addDays(date, -30), to: date });
  const start = useMutation(api.templates.start);
  const [logOpen, setLogOpen] = useState<null | "quick">(null);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [session, setSession] = useState<Id<"workouts"> | "new" | null>(null);

  const totals = sumDay(entries ?? []);
  const burned = (workouts ?? []).reduce((s, w) => s + w.burned, 0);
  const budget = profile.calorieGoal + (profile.subtractExercise ? burned : 0);
  const remaining = budget - totals.kcal;
  const remainingLabel = Math.abs(Math.round(remaining)).toLocaleString();
  const isToday = date === todayISO();
  const pct = budget > 0 ? Math.min(totals.kcal / budget, 1) : 0;

  const latest = weights?.length ? weights[weights.length - 1] : undefined;
  const weekAgo = weights?.filter((w) => w.date <= addDays(date, -6)).pop() ?? weights?.[0];
  const delta = latest && weekAgo && weekAgo !== latest ? kgTo(profile.units, latest.weightKg - weekAgo.weightKg) : undefined;
  const last14 = (weights ?? []).filter((w) => w.date > addDays(date, -14));

  const tpl = planned?.template ?? null;
  const tplSession = planned?.session ?? null;
  const others = (workouts ?? []).filter((w) => !tplSession || w._id !== tplSession._id);

  const startPlanned = async () => {
    if (!tpl) return;
    const id = await start({ templateId: tpl._id, date });
    setSession(id);
  };

  const calories = (
    <section className={`section cal-block panel hero${remaining < 0 ? " is-over" : ""}`} aria-label="Calorie budget">
      <div className="hero-top">
        <span className="eyebrow">{remaining >= 0 ? (isToday ? "Left today" : "Left that day") : "Over budget"}</span>
        <span className="eyebrow num">{Math.round((budget > 0 ? totals.kcal / budget : 0) * 100)}% eaten</span>
      </div>
      <div className="hero-num">
        <span className="hero-value num" style={{ "--figures": remainingLabel.length } as CSSProperties}>
          {remainingLabel}
        </span>
        <span className="hero-unit">kcal</span>
      </div>
      <div className={`bar hero-bar${remaining < 0 ? " over" : ""}`} role="progressbar" aria-label="Calories eaten" aria-valuenow={Math.round(totals.kcal)} aria-valuemax={budget}>
        <i style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="stats">
        <div><div className="k">Eaten</div><div className="v num">{Math.round(totals.kcal).toLocaleString()}</div></div>
        <div><div className="k">Goal</div><div className="v num">{profile.calorieGoal.toLocaleString()}</div></div>
        {(burned > 0 || profile.subtractExercise) && (
          <div>
            <div className="k">Burned{profile.subtractExercise && <span className="sr-only"> (added to budget)</span>}</div>
            <div className="v num">{profile.subtractExercise && burned > 0 && "+"}{Math.round(burned).toLocaleString()}</div>
          </div>
        )}
      </div>
      <MacroRows macros={macros} totals={totals} />
    </section>
  );

  const training = (
    <section className="section" aria-label="Training">
      <div className="section-head">
        <h2 className="section-title">Training</h2>
        <span className="section-meta">{WEEKDAYS_LONG[weekdayIndex(date)]}</span>
      </div>
      <div className="panel"><div className="rows">
        {planned === undefined || workouts === undefined ? (
          <div className="row-item"><div className="skeleton" style={{ height: 18, width: "50%" }} /></div>
        ) : (
          <>
            {tpl && !tplSession && (
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">{tpl.name}</div>
                  <div className="row-sub">{plural(tpl.exercises.length, "exercise")} · planned</div>
                </span>
                <button className="btn btn-primary btn-sm" onClick={startPlanned}>Start</button>
              </div>
            )}
            {tplSession && (
              <button className="row-item" onClick={() => setSession(tplSession._id)}>
                <span className="row-main">
                  <div className="row-title">
                    {tplSession.status === "active" && <span className="status-dot" aria-hidden />}
                    {tplSession.title}
                  </div>
                  <div className="row-sub">
                    {tplSession.status === "active"
                      ? `In progress · ${setCount(tplSession)} of ${setCount(tplSession, false)} sets`
                      : `Done · ${plural(setCount(tplSession), "set")}`}
                  </div>
                </span>
                {tplSession.status === "active" ? <span className="btn btn-sm">Resume</span> : <ChevronRight size={16} className="row-chevron" />}
              </button>
            )}
            {others.map((w) => (
              <button key={w._id} className="row-item" onClick={() => setSession(w._id)}>
                <span className="row-main">
                  <div className="row-title">{w.title}</div>
                  <div className="row-sub">
                    {[plural(w.exercises.length, "exercise"), setCount(w) ? plural(setCount(w), "set") : null, w.burned ? `${Math.round(w.burned)} kcal` : null].filter(Boolean).join(" · ")}
                  </div>
                </span>
                <ChevronRight size={16} className="row-chevron" />
              </button>
            ))}
            {!tpl && others.length === 0 && (
              <div className="row-item">
                <span className="row-main"><div className="row-title dim nowrap">Rest day</div></span>
                <button className="btn btn-ghost btn-sm" onClick={() => setSession("new")}><Plus size={14} /> Log workout</button>
              </div>
            )}
          </>
        )}
      </div></div>
    </section>
  );

  const weight = (
    <section className="section" aria-label="Weight">
      <div className="section-head"><h2 className="section-title">Weight</h2></div>
      <div className="rows">
        <button className="row-item" onClick={() => navigate("weight")} style={{ minHeight: 64 }}>
          {latest ? (
            <>
              <span className="row-main">
                <div className="hstack" style={{ alignItems: "baseline", gap: 6 }}>
                  <span className="mid num">{fmtW(profile.units, latest.weightKg)}</span>
                  <span className="unit">{wUnit(profile.units)}</span>
                </div>
                <div className="row-sub">
                  {delta === undefined ? relLabel(latest.date) : `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${Math.abs(delta).toFixed(1)} ${wUnit(profile.units)} over 7 days`}
                </div>
              </span>
              {last14.length > 1 && (
                <span style={{ width: 112, flex: "none" }} aria-hidden>
                  <LineChart points={last14.map((w) => ({ date: w.date, value: kgTo(profile.units, w.weightKg) }))} from={addDays(date, -13)} to={date} height={36} showTrend={false} bare color="var(--accent-2)" />
                </span>
              )}
            </>
          ) : (
            <>
              <span className="row-main"><div className="row-title dim">No weigh-ins yet</div></span>
              <span className="small muted nowrap">Log weight</span>
            </>
          )}
          <ChevronRight size={16} className="row-chevron" />
        </button>
      </div>
    </section>
  );

  const log = (
    <section className="section" aria-label="Food log">
      <div className="section-head">
        <h2 className="section-title">Food log</h2>
        <span className="section-meta num">{entries?.length ? `${entries.length} ${entries.length === 1 ? "entry" : "entries"}` : ""}</span>
      </div>
      {entries === undefined ? (
        <div className="rows">{[0, 1, 2].map((i) => <div key={i} className="row-item"><div className="skeleton" style={{ height: 18, width: `${60 - i * 10}%` }} /></div>)}</div>
      ) : (
        <LogList entries={entries} macros={macros} onEdit={setEditing} emptyText={isToday ? "Nothing logged yet today." : "Nothing logged this day."} />
      )}
    </section>
  );

  return (
    <>
      <header className="page-head hero-head">
        <div className="hstack" style={{ gap: 12 }}>
          <span className="mobile-only"><Mark size={34} /></span>
          <div>
          <h1 className="page-title">{relLabel(date)}</h1>
          <div className="page-sub">{longDate(date)}</div>
          </div>
        </div>
        <DateSwitch date={date} onChange={setDate} compact />
      </header>

      <div className="cols">
        <div className="col">
          {calories}
          <div className="pad mobile-only">
            <button className="btn btn-primary btn-lg btn-block" onClick={() => setLogOpen("quick")}>
              <Plus size={18} /> Log food
            </button>
          </div>
          {training}
          {weight}
        </div>
        <div className="col">
          <section className="section desk-only" aria-label="Quick add">
            <div className="section-head">
              <h2 className="section-title">Quick add</h2>
              <button className="link" onClick={() => { sessionStorage.setItem("anima-food-mode", "search"); navigate("food"); }}>Search foods</button>
            </div>
            <div className="pad"><QuickAddForm date={date} inline /></div>
          </section>
          {log}
        </div>
      </div>

      <LogFoodSheet open={logOpen !== null} date={date} onClose={() => setLogOpen(null)} />
      <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />
      <WorkoutEditor open={session !== null} workoutId={session === "new" ? null : session} units={profile.units} onClose={() => setSession(null)} />
    </>
  );
}
