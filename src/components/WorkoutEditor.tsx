import { useMutation, useQuery } from "convex/react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { dayLabel, todayISO } from "../lib/date";
import { useApp } from "../lib/state";
import { dUnit, kmTo, parseNum, round, toKm, type Units } from "../lib/units";
import { fmtExact, toUnit, useWeightUnits } from "../lib/weightUnits";
import { WeightCell, WeightPicker } from "./WeightPicker";
import { Segmented } from "./Controls";
import { Sheet } from "./Sheet";

/** kg: stored weight (undefined = not entered). */
type SetDraft = { reps: string; kg: number | undefined; done: boolean };
type ExDraft = {
  key: number;
  name: string;
  kind: "strength" | "cardio";
  sets: SetDraft[];
  duration: string;
  distance: string;
  kcal: string;
  done: boolean;
};
let keySeq = 1;
const newEx = (name = "", kind: ExDraft["kind"] = "strength"): ExDraft => ({
  key: keySeq++, name, kind, sets: [{ reps: "", kg: undefined, done: false }], duration: "", distance: "", kcal: "", done: false,
});
const fmtNum = (n: number, d = 1) => String(round(n, d));

function fromDoc(w: Doc<"workouts">, u: Units): ExDraft[] {
  return w.exercises.map((e) => ({
    key: keySeq++,
    name: e.name,
    kind: e.kind,
    sets: (e.sets ?? []).map((s) => ({ reps: s.reps ? String(s.reps) : "", kg: s.weightKg ? s.weightKg : undefined, done: s.done !== false })),
    duration: e.durationMin?.toString() ?? "",
    distance: e.distanceKm !== undefined ? fmtNum(kmTo(u, e.distanceKm), 2) : "",
    kcal: e.kcal?.toString() ?? "",
    done: e.done !== false,
  }));
}

/**
 * Logs a session. With `workoutId` it edits that session (live-loaded); a
 * session started from a template is "active": every set has a confirm tick,
 * progress autosaves, and Finish keeps only the confirmed sets.
 */
export function WorkoutEditor({
  open,
  workoutId,
  units,
  onClose,
}: {
  open: boolean;
  workoutId: Id<"workouts"> | null;
  units: Units;
  onClose: () => void;
}) {
  const save = useMutation(api.workouts.save);
  const remove = useMutation(api.workouts.remove);
  const doc = useQuery(api.workouts.get, open && workoutId ? { id: workoutId } : "skip");
  const names = useQuery(api.workouts.exerciseNames, open ? {} : "skip") ?? [];
  const { toast, date: selDate } = useApp();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [exs, setExs] = useState<ExDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pick, setPick] = useState<{ key: number; i: number } | null>(null);
  const { unitFor, setUnit } = useWeightUnits(units);
  useEffect(() => {
    if (!open) setPick(null);
  }, [open]);
  const initFor = useRef<string | null>(null);

  // Initialise the draft once per opened session.
  useEffect(() => {
    if (!open) {
      initFor.current = null;
      return;
    }
    const key = workoutId ?? "new";
    if (initFor.current === key) return;
    if (workoutId && !doc) return;
    initFor.current = key;
    setDirty(false);
    if (doc) {
      setTitle(doc.title);
      setDate(doc.date);
      setNotes(doc.notes ?? "");
      setExs(fromDoc(doc, units));
    } else {
      setTitle("");
      setDate(selDate);
      setNotes("");
      setExs([newEx()]);
    }
  }, [open, workoutId, doc, units, selDate]);

  const active = doc?.status === "active";
  const exNames = useMemo(() => [...new Set(exs.map((e) => e.name.trim()).filter((n) => n.length > 1))], [exs]);
  const last = useQuery(api.workouts.lastPerformance, open && exNames.length ? { names: exNames, excludeId: workoutId ?? undefined } : "skip") ?? {};

  const edit = (fn: (xs: ExDraft[]) => ExDraft[]) => {
    setExs(fn);
    setDirty(true);
  };
  const patch = (key: number, p: Partial<ExDraft>) => edit((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const patchSet = (key: number, i: number, p: Partial<SetDraft>) =>
    edit((xs) => xs.map((x) => (x.key === key ? { ...x, sets: x.sets.map((s, j) => (j === i ? { ...s, ...p } : s)) } : x)));

  const build = (finishing: boolean) => {
    const keepAll = active && !finishing;
    return exs
      .filter((e) => e.name.trim())
      .map((e) =>
        e.kind === "strength"
          ? {
              name: e.name.trim(),
              kind: e.kind,
              sets: e.sets
                .map((s) => ({ reps: parseNum(s.reps) ?? 0, weightKg: s.kg ?? 0, ...(active ? { done: s.done } : {}) }))
                .filter((s) => keepAll || s.reps > 0),
            }
          : {
              name: e.name.trim(),
              kind: e.kind,
              durationMin: parseNum(e.duration),
              distanceKm: parseNum(e.distance) !== undefined ? toKm(units, parseNum(e.distance)!) : undefined,
              kcal: parseNum(e.kcal),
              ...(active ? { done: e.done } : {}),
            },
      );
  };
  const autoTitle = () => {
    const named = exs.filter((e) => e.name.trim());
    return named.length === 1 ? named[0].name.trim() : named.some((e) => e.kind === "strength") ? "Strength" : "Cardio";
  };

  // Autosave an active (template) session so closing the sheet keeps progress.
  useEffect(() => {
    if (!open || !active || !dirty || !workoutId) return;
    const t = window.setTimeout(() => {
      void save({ id: workoutId, date, title: title.trim() || autoTitle(), notes: notes || undefined, exercises: build(false), status: "active", templateId: doc?.templateId });
      setDirty(false);
    }, 600);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exs, title, notes, dirty, active, open]);

  const valid = exs.some((e) => e.name.trim());
  const doneCount = exs.reduce((a, e) => a + (e.kind === "strength" ? e.sets.filter((s) => s.done).length : 0), 0);
  const totalCount = exs.reduce((a, e) => a + (e.kind === "strength" ? e.sets.length : 0), 0);

  const submit = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      await save({
        id: workoutId ?? undefined,
        date,
        title: title.trim() || autoTitle(),
        notes: notes || undefined,
        exercises: build(true),
        templateId: doc?.templateId,
        status: active ? "done" : doc?.status,
      });
      setDirty(false);
      toast(active ? "Workout finished" : workoutId ? "Workout updated" : "Workout logged");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const prevText = (name: string, i: number) => {
    const p = last[name.trim().toLowerCase()];
    if (!p || !p.sets.length) return "–";
    const s = p.sets[i];
    if (!s) return "–";
    return s.weightKg ? `${fmtExact(toUnit(s.weightKg, unitFor(name)))} × ${s.reps}` : `${s.reps} reps`;
  };
  /** Where the ruler starts for an empty set: this set last time, else the set above. */
  const fallbackKg = (e: ExDraft, i: number) => {
    const p = last[e.name.trim().toLowerCase()];
    return p?.sets[i]?.weightKg || p?.sets[p.sets.length - 1]?.weightKg || e.sets.slice(0, i).reverse().find((x) => x.kg)?.kg || 0;
  };
  const hint = (e: ExDraft) => {
    const p = last[e.name.trim().toLowerCase()];
    if (!p) return null;
    if (e.kind === "cardio")
      return `Last ${dayLabel(p.date)}: ${[p.durationMin ? `${p.durationMin} min` : null, p.distanceKm ? `${fmtNum(kmTo(units, p.distanceKm), 2)} ${dUnit(units)}` : null].filter(Boolean).join(" · ") || "logged"}`;
    return `Last time ${dayLabel(p.date)}`;
  };

  const loading = !!workoutId && !doc;
  const fromPlan = (e: ExDraft) => active && !!doc?.exercises.some((x) => x.name === e.name);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={active ? title : workoutId ? "Edit workout" : "New workout"}
      footer={
        <>
          {workoutId && (
            <button
              className="btn btn-danger btn-lg"
              aria-label="Delete workout"
              onClick={async () => {
                await remove({ id: workoutId });
                toast("Workout deleted");
                onClose();
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={!valid || saving || loading} onClick={submit}>
            {saving ? "Saving…" : active ? `Finish · ${doneCount}/${totalCount} sets` : workoutId ? "Save" : "Save workout"}
          </button>
        </>
      }
    >
      {loading ? (
        <div className="pad"><div className="skeleton" style={{ height: 120 }} /></div>
      ) : (
        <div className="vstack" style={{ gap: 12 }}>
          {active ? (
            <div className="pad small muted">{dayLabel(date)} · tick each set as you finish it. Progress saves as you go.</div>
          ) : (
            <div className="pad hstack" style={{ gap: 8 }}>
              <input className="input" style={{ flex: 1, fontWeight: 550 }} placeholder="Workout name" value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} aria-label="Workout title" />
              <input type="date" className="input" style={{ width: 150 }} value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
            </div>
          )}

          <div>
            {exs.map((e, i) => (
              <div key={e.key} className="ex-block">
                <div className="ex-head">
                  {fromPlan(e) ? (
                    <div className="ex-name ellipsis">{e.name}</div>
                  ) : (
                    <NameInput value={e.name} names={names} autoFocus={!workoutId && i === exs.length - 1 && i > 0} onChange={(name, kind) => patch(e.key, kind ? { name, kind } : { name })} />
                  )}
                  {!fromPlan(e) && (
                    <Segmented
                      value={e.kind}
                      onChange={(kind) => patch(e.key, { kind })}
                      label="Exercise type"
                      options={[{ value: "strength", label: "Sets" }, { value: "cardio", label: "Cardio" }]}
                    />
                  )}
                  <button className="icon-btn" aria-label={`Remove ${e.name || "exercise"}`} onClick={() => edit((xs) => xs.filter((x) => x.key !== e.key))}>
                    <X size={16} />
                  </button>
                </div>
                {hint(e) && <div className="ex-hint ellipsis">{hint(e)}</div>}

                {e.kind === "strength" ? (
                  <>
                    <table className="set-table">
                      <thead>
                        <tr>
                          <th>Set</th>
                          <th>Previous</th>
                          <th style={{ textAlign: "center" }}>Weight</th>
                          <th style={{ textAlign: "center" }}>Reps</th>
                          <th>{active ? <span className="sr-only">Done</span> : null}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {e.sets.map((s, si) => (
                          <Fragment key={si}>
                          <tr className={active && s.done ? "done" : undefined}>
                            <td className="idx num">{si + 1}</td>
                            <td className="prev num">{prevText(e.name, si)}</td>
                            <td className="wcol">
                              <WeightCell kg={s.kg} unit={unitFor(e.name)} label={`${e.name || "Exercise"} set ${si + 1}`}
                                open={pick?.key === e.key && pick.i === si}
                                onClick={() => setPick((p) => (p?.key === e.key && p.i === si ? null : { key: e.key, i: si }))} />
                            </td>
                            <td>
                              <input className="input num" inputMode="numeric" pattern="[0-9]*" placeholder="0" value={s.reps} aria-label={`${e.name} set ${si + 1} reps`}
                                onChange={(ev) => patchSet(e.key, si, { reps: ev.target.value.replace(/\D/g, "") })} onFocus={(ev) => ev.target.select()} />
                            </td>
                            <td>
                              {active ? (
                                <button className="check" aria-pressed={s.done} aria-label={`Confirm ${e.name} set ${si + 1}`} onClick={() => patchSet(e.key, si, { done: !s.done })}>
                                  <Check size={16} strokeWidth={2.5} />
                                </button>
                              ) : (
                                <button className="icon-btn" aria-label={`Remove set ${si + 1}`} disabled={e.sets.length === 1}
                                  onClick={() => { setPick(null); patch(e.key, { sets: e.sets.filter((_, xi) => xi !== si) }); }}>
                                  <X size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                          {pick?.key === e.key && pick.i === si && (
                            <tr className="picker-row">
                              <td colSpan={5} className="picker-cell">
                                <WeightPicker
                                  kg={s.kg}
                                  fallbackKg={fallbackKg(e, si)}
                                  unit={unitFor(e.name)}
                                  onUnit={(u) => setUnit(e.name, u)}
                                  onChange={(kg) => patchSet(e.key, si, { kg })}
                                  label={`${e.name || "Exercise"} set ${si + 1}`}
                                  onDone={() => setPick(null)}
                                />
                              </td>
                            </tr>
                          )}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                    <div className="ex-foot">
                      <button className="btn btn-ghost btn-sm" onClick={() => patch(e.key, { sets: [...e.sets, { ...e.sets[e.sets.length - 1], done: false }] })}>
                        <Plus size={14} /> Add set
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="cardio-grid" style={active ? { gridTemplateColumns: "repeat(3, minmax(0, 1fr)) 36px", alignItems: "end" } : undefined}>
                    {([
                      ["duration", "min", "Duration"],
                      ["distance", dUnit(units), "Distance"],
                      ["kcal", "kcal", "Burned"],
                    ] as const).map(([k, suf, lbl]) => (
                      <label key={k} className="field">
                        <span>{lbl}</span>
                        <div className="input-wrap">
                          <input className="input num" inputMode="decimal" placeholder="–" value={e[k]} onChange={(ev) => patch(e.key, { [k]: ev.target.value.replace(/[^0-9.,]/g, "") } as Partial<ExDraft>)} />
                          <span className="suffix">{suf}</span>
                        </div>
                      </label>
                    ))}
                    {active && (
                      <button className="check" aria-pressed={e.done} aria-label={`Confirm ${e.name}`} onClick={() => patch(e.key, { done: !e.done })}>
                        <Check size={16} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="pad vstack" style={{ gap: 12 }}>
            <button className="btn btn-block" onClick={() => edit((xs) => [...xs, newEx()])}>
              <Plus size={16} /> Add exercise
            </button>
            <textarea className="input" placeholder="Notes (optional)" value={notes} onChange={(e) => { setNotes(e.target.value); setDirty(true); }} aria-label="Notes" />
          </div>
        </div>
      )}
    </Sheet>
  );
}

export function NameInput({
  value,
  names,
  onChange,
  autoFocus,
  placeholder = "Exercise name",
}: {
  value: string;
  names: { name: string; kind: "strength" | "cardio"; count: number }[];
  onChange: (name: string, kind?: "strength" | "cardio") => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [focus, setFocus] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const q = value.trim().toLowerCase();
  const matches = names.filter((n) => (q ? n.name.toLowerCase().includes(q) && n.name.toLowerCase() !== q : true)).slice(0, 6);
  const show = focus && matches.length > 0;
  return (
    <div className="input-wrap" style={{ flex: 1 }}>
      <input
        className="input"
        style={{ height: 36, fontWeight: 550 }}
        placeholder={placeholder}
        value={value}
        autoFocus={autoFocus}
        aria-label="Exercise name"
        aria-autocomplete="list"
        onChange={(e) => {
          onChange(e.target.value);
          setActiveIdx(0);
        }}
        onFocus={() => setFocus(true)}
        onBlur={() => setTimeout(() => setFocus(false), 120)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx((a) => Math.min(a + 1, matches.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx((a) => Math.max(a - 1, 0)); }
          if (e.key === "Enter") { e.preventDefault(); onChange(matches[activeIdx].name, matches[activeIdx].kind); setFocus(false); }
        }}
      />
      {show && (
        <div className="suggest" role="listbox">
          {matches.map((m, i) => (
            <button key={m.name} role="option" data-active={i === activeIdx} aria-selected={i === activeIdx}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChange(m.name, m.kind); setFocus(false); }}>
              <span>{m.name}</span>
              <span className="small faint num">{m.count}×</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
