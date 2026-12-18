import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { DateSwitch, Segmented } from "../components/Controls";
import { EditEntrySheet, FoodSearch, QuickAddForm } from "../components/FoodSheets";
import { MacroRows } from "../components/Macros";
import { LogList } from "../components/MealList";
import { enabledMacros, sumDay, useProfile, type FoodEntry } from "../lib/data";
import { dayLabel } from "../lib/date";
import { useApp } from "../lib/state";

export function Food() {
  const { date, setDate } = useApp();
  const profile = useProfile();
  const macros = enabledMacros(profile);
  const entries = useQuery(api.food.byDate, { date });
  const [mode, setMode] = useState<"quick" | "search">(() => {
    // Today's "Search foods" link opens this page in search mode.
    const m = sessionStorage.getItem("anima-food-mode");
    sessionStorage.removeItem("anima-food-mode");
    return m === "search" ? "search" : "quick";
  });
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const t = sumDay(entries ?? []);
  const left = profile.calorieGoal - t.kcal;

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Food</h1>
          <div className="page-sub">{dayLabel(date)}</div>
        </div>
        <DateSwitch date={date} onChange={setDate} />
      </header>

      <div className="cols">
        <div className="col">
          <section className="section" aria-label="Add food">
            <div className="pad" style={{ marginBottom: 16 }}>
              <Segmented value={mode} onChange={setMode} label="How to log" options={[{ value: "quick", label: "Quick add" }, { value: "search", label: "Search foods" }]} />
            </div>
            {mode === "quick" ? <div className="pad"><QuickAddForm date={date} /></div> : <FoodSearch date={date} onAdded={() => setMode("quick")} />}
          </section>
        </div>

        <div className="col">
          <section className="section panel" aria-label="Totals">
            <div className="stats">
              <div><div className="k">Logged</div><div className="v num">{Math.round(t.kcal).toLocaleString()}<span className="u">kcal</span></div></div>
              <div><div className="k">{left >= 0 ? "Remaining" : "Over"}</div><div className={`v num${left < 0 ? " over" : ""}`}>{Math.abs(Math.round(left)).toLocaleString()}<span className="u">kcal</span></div></div>
            </div>
            <MacroRows macros={macros} totals={t} />
          </section>
          <section className="section" aria-label="Food log">
            <div className="section-head"><h2 className="section-title">Food log</h2></div>
            <LogList entries={entries ?? []} macros={macros} onEdit={setEditing} emptyText="Nothing logged this day." />
          </section>
        </div>
      </div>
      <EditEntrySheet entry={editing} onClose={() => setEditing(null)} />
    </>
  );
}
