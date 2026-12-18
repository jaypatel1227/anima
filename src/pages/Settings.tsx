import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { NumField, Segmented, Switch } from "../components/Controls";
import { Sheet } from "../components/Sheet";
import { useProfile, type MacroKey } from "../lib/data";
import { useApp } from "../lib/state";
import { kgTo, parseNum, round, toKg, wUnit, type Units } from "../lib/units";

const MACROS: { key: MacroKey; label: string; track: "trackProtein" | "trackCarbs" | "trackFat"; target: "proteinG" | "carbsG" | "fatG"; kcalPerG: number }[] = [
  { key: "protein", label: "Protein", track: "trackProtein", target: "proteinG", kcalPerG: 4 },
  { key: "carbs", label: "Carbs", track: "trackCarbs", target: "carbsG", kcalPerG: 4 },
  { key: "fat", label: "Fat", track: "trackFat", target: "fatG", kcalPerG: 9 },
];

export function Settings() {
  const viewer = useQuery(api.users.viewer);
  const profile = useProfile();
  const update = useMutation(api.profile.update);
  const deleteAccount = useMutation(api.users.deleteAccount);
  const { signOut } = useAuthActions();
  const { toast } = useApp();
  const [f, setF] = useState({ kcal: "", protein: "", carbs: "", fat: "", goalW: "" });
  const [confirmDel, setConfirmDel] = useState(false);

  const goalWStr = profile.goalWeightKg !== undefined ? String(round(kgTo(profile.units, profile.goalWeightKg), 1)) : "";
  useEffect(() => {
    if (!profile.loaded) return;
    setF({ kcal: String(profile.calorieGoal), protein: String(profile.proteinG), carbs: String(profile.carbsG), fat: String(profile.fatG), goalW: goalWStr });
  }, [profile.loaded, profile.calorieGoal, profile.proteinG, profile.carbsG, profile.fatG, goalWStr]);

  const goalKcal = parseNum(f.kcal) ?? 0;
  const dirty =
    profile.loaded &&
    (String(profile.calorieGoal) !== f.kcal || String(profile.proteinG) !== f.protein || String(profile.carbsG) !== f.carbs || String(profile.fatG) !== f.fat || goalWStr !== f.goalW);
  const allOn = profile.trackProtein && profile.trackCarbs && profile.trackFat;
  const macroKcal = MACROS.reduce((a, m) => a + (parseNum(f[m.key]) ?? 0) * m.kcalPerG, 0);

  const saveGoals = async () => {
    const gw = parseNum(f.goalW);
    await update({
      calorieGoal: Math.round(goalKcal),
      proteinG: Math.round(parseNum(f.protein) ?? profile.proteinG),
      carbsG: Math.round(parseNum(f.carbs) ?? profile.carbsG),
      fatG: Math.round(parseNum(f.fat) ?? profile.fatG),
      goalWeightKg: gw !== undefined ? toKg(profile.units, gw) : null,
    });
    toast("Goals saved");
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <div className="page-sub ellipsis">{viewer?.email ?? ""}</div>
        </div>
        {dirty && <button className="btn btn-primary btn-sm" disabled={goalKcal <= 0} onClick={saveGoals}>Save changes</button>}
      </header>

      <div className="cols even">
        <div className="col">
          <section className="section" aria-label="Goals">
            <div className="section-head"><h2 className="section-title">Goals</h2></div>
            <div className="rows">
              <div className="row-item">
                <span className="row-main"><div className="row-title">Calories per day</div></span>
                <div style={{ width: 132 }}><NumField value={f.kcal} onChange={(v) => setF({ ...f, kcal: v })} suffix="kcal" integer label="Calorie goal" inputClass="input num" bare /></div>
              </div>
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">Goal weight</div>
                  <div className="row-sub">Optional, drawn on the weight chart</div>
                </span>
                <div style={{ width: 132 }}><NumField value={f.goalW} onChange={(v) => setF({ ...f, goalW: v })} suffix={wUnit(profile.units)} placeholder="–" label="Goal weight" inputClass="input num" bare /></div>
              </div>
            </div>
          </section>

          <section className="section" aria-label="Macros">
            <div className="section-head"><h2 className="section-title">Macros</h2><span className="section-meta">Track only what you want</span></div>
            <div className="rows">
              {MACROS.map((m) => {
                const on = profile[m.track];
                return (
                  <div className="row-item" key={m.key}>
                    <Switch label={`Track ${m.label.toLowerCase()}`} checked={on} onChange={(v) => update({ [m.track]: v })} />
                    <span className="row-main"><div className={`row-title${on ? "" : " dim"}`}>{m.label}</div></span>
                    {on && (
                      <div style={{ width: 132 }}>
                        <NumField value={f[m.key]} onChange={(v) => setF({ ...f, [m.key]: v })} suffix="g / day" integer label={`${m.label} target`} inputClass="input num" bare />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="foot-note">
              {allOn
                ? `Targets add up to ${Math.round(macroKcal).toLocaleString()} kcal${goalKcal > 0 && Math.abs(macroKcal - goalKcal) > 50 ? `, ${Math.abs(Math.round(macroKcal - goalKcal))} ${macroKcal > goalKcal ? "over" : "under"} your calorie goal` : ""}.`
                : "Turned-off macros are hidden everywhere. Anything already logged is kept."}
            </p>
          </section>
        </div>

        <div className="col">
          <section className="section" aria-label="Preferences">
            <div className="section-head"><h2 className="section-title">Preferences</h2></div>
            <div className="rows">
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">Units</div>
                  <div className="row-sub">Body weight, lifts, distance</div>
                </span>
                <Segmented<Units> value={profile.units} onChange={(units) => update({ units })} label="Units" options={[{ value: "imperial", label: "lb · mi" }, { value: "metric", label: "kg · km" }]} />
              </div>
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">Eat back exercise</div>
                  <div className="row-sub">Add workout calories to the day’s budget</div>
                </span>
                <Switch label="Eat back exercise calories" checked={profile.subtractExercise} onChange={(v) => update({ subtractExercise: v })} />
              </div>
            </div>
          </section>

          <section className="section" aria-label="Account">
            <div className="section-head"><h2 className="section-title">Account</h2></div>
            <div className="rows">
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">Signed in</div>
                  <div className="row-sub">{viewer?.email ?? "…"}</div>
                </span>
                <button className="btn btn-sm" onClick={() => void signOut()}>Sign out</button>
              </div>
              <div className="row-item">
                <span className="row-main">
                  <div className="row-title">Delete account</div>
                  <div className="row-sub">Erase every entry and your login</div>
                </span>
                <button className="btn btn-danger btn-sm" onClick={() => setConfirmDel(true)}>Delete</button>
              </div>
            </div>
            <p className="foot-note">Food data © Open Food Facts contributors (ODbL).</p>
          </section>
        </div>
      </div>

      <Sheet
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        title="Delete everything?"
        footer={
          <>
            <button className="btn btn-lg" style={{ flex: 1 }} onClick={() => setConfirmDel(false)}>Keep my data</button>
            <button className="btn btn-danger btn-lg" style={{ flex: 1 }} onClick={async () => { await deleteAccount(); await signOut(); }}>Delete forever</button>
          </>
        }
      >
        <p className="pad muted">This permanently removes your food log, weigh-ins, workouts, templates, goals and your login. It can’t be undone.</p>
      </Sheet>
    </>
  );
}
