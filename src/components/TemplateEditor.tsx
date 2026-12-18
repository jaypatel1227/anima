import { useMutation, useQuery } from "convex/react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { WEEKDAYS } from "../lib/date";
import { useApp } from "../lib/state";
import { dUnit, kmTo, parseNum, round, toKm, type Units } from "../lib/units";
import { useWeightUnits } from "../lib/weightUnits";
import { WeightCell, WeightPicker } from "./WeightPicker";
import { Segmented } from "./Controls";
import { Sheet } from "./Sheet";
import { NameInput } from "./WorkoutEditor";

type Draft = {
  key: number;
  name: string;
  kind: "strength" | "cardio";
  sets: string;
  reps: string;
  /** Target weight, stored kg (undefined = none). */
  kg: number | undefined;
  duration: string;
  distance: string;
};
let seq = 1;
const blank = (): Draft => ({ key: seq++, name: "", kind: "strength", sets: "3", reps: "", kg: undefined, duration: "", distance: "" });
const s = (n: number | undefined, d = 1) => (n === undefined ? "" : String(round(n, d)));

export function TemplateEditor({
  open,
  template,
  plan,
  units,
  onClose,
}: {
  open: boolean;
  template: Doc<"workoutTemplates"> | null;
  plan: (Id<"workoutTemplates"> | null)[];
  units: Units;
  onClose: () => void;
}) {
  const save = useMutation(api.templates.save);
  const remove = useMutation(api.templates.remove);
  const names = useQuery(api.workouts.exerciseNames, open ? {} : "skip") ?? [];
  const { toast } = useApp();
  const [name, setName] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [exs, setExs] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const { unitFor, setUnit } = useWeightUnits(units);

  useEffect(() => {
    if (!open) return;
    setPick(null);
    setName(template?.name ?? "");
    setDays(template ? plan.flatMap((id, i) => (id === template._id ? [i] : [])) : []);
    setExs(
      template
        ? template.exercises.map((e) => ({
            key: seq++,
            name: e.name,
            kind: e.kind,
            sets: s(e.targetSets, 0),
            reps: s(e.targetReps, 0),
            kg: e.targetWeightKg || undefined,
            duration: s(e.targetDurationMin, 0),
            distance: e.targetDistanceKm ? s(kmTo(units, e.targetDistanceKm), 2) : "",
          }))
        : [blank()],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, template?._id]);

  const patch = (key: number, p: Partial<Draft>) => setExs((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) =>
    setExs((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const takenElsewhere = (i: number) => !!plan[i] && plan[i] !== template?._id;
  const valid = name.trim() && exs.some((e) => e.name.trim());

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      await save({
        id: template?._id,
        name: name.trim(),
        days,
        exercises: exs
          .filter((e) => e.name.trim())
          .map((e) =>
            e.kind === "strength"
              ? {
                  name: e.name.trim(),
                  kind: e.kind,
                  targetSets: parseNum(e.sets),
                  targetReps: parseNum(e.reps),
                  targetWeightKg: e.kg,
                }
              : {
                  name: e.name.trim(),
                  kind: e.kind,
                  targetDurationMin: parseNum(e.duration),
                  targetDistanceKm: parseNum(e.distance) !== undefined ? toKm(units, parseNum(e.distance)!) : undefined,
                },
          ),
      });
      toast(template ? "Template saved" : "Template created");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={template ? "Edit template" : "New template"}
      footer={
        <>
          {template && (
            <button
              className="btn btn-danger btn-lg"
              aria-label="Delete template"
              onClick={async () => {
                await remove({ id: template._id });
                toast("Template deleted");
                onClose();
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button className="btn btn-primary btn-lg" style={{ flex: 1 }} disabled={!valid || busy} onClick={submit}>
            {busy ? "Saving…" : "Save template"}
          </button>
        </>
      }
    >
      <div className="vstack" style={{ gap: 16 }}>
        <div className="pad vstack" style={{ gap: 12 }}>
          <label className="field">
            <span>Name</span>
            <input className="input" value={name} placeholder="e.g. Push" onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Template name" />
          </label>
          <div className="field">
            <span>Days</span>
            <div className="day-chips" role="group" aria-label="Days">
              {WEEKDAYS.map((d, i) => (
                <button
                  key={d}
                  className="chip"
                  aria-pressed={days.includes(i)}
                  aria-label={d}
                  onClick={() => setDays((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))}
                  style={!days.includes(i) && takenElsewhere(i) ? { color: "var(--text-3)" } : undefined}
                >
                  {d.slice(0, 2)}
                </button>
              ))}
            </div>
            {days.some(takenElsewhere) && <div className="xs faint">Days already planned for another template switch to this one.</div>}
          </div>
        </div>

        <div>
          <div className="section-head"><h3 className="section-title">Exercises</h3><span className="section-meta num">{exs.filter((e) => e.name.trim()).length}</span></div>
          {exs.map((e, i) => (
            <div key={e.key} className="tpl-ex">
              <div className="hstack" style={{ gap: 4 }}>
                <span className="small faint num" style={{ width: 18 }}>{i + 1}</span>
                <NameInput value={e.name} names={names} autoFocus={!template && i > 0 && i === exs.length - 1} onChange={(n, kind) => patch(e.key, kind ? { name: n, kind } : { name: n })} />
                <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                <button className="icon-btn" aria-label="Move down" disabled={i === exs.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                <button className="icon-btn" aria-label="Remove exercise" onClick={() => setExs((xs) => xs.filter((x) => x.key !== e.key))}><X size={15} /></button>
              </div>
              <div className="hstack" style={{ gap: 8, paddingLeft: 22 }}>
                <Segmented value={e.kind} onChange={(kind) => patch(e.key, { kind })} label="Type" options={[{ value: "strength", label: "Sets" }, { value: "cardio", label: "Cardio" }]} />
              </div>
              <div className="tpl-targets" style={{ paddingLeft: 22, gridTemplateColumns: e.kind === "cardio" ? "repeat(2, minmax(0, 1fr))" : undefined }}>
                {e.kind === "strength" ? (
                  <>
                    <Target label="Sets" value={e.sets} onChange={(v) => patch(e.key, { sets: v })} integer />
                    <Target label="Reps" value={e.reps} onChange={(v) => patch(e.key, { reps: v })} integer />
                    <div className="field">
                      <span>Weight</span>
                      <WeightCell kg={e.kg} unit={unitFor(e.name)} label={`${e.name || "Exercise"} target`} placeholder="Optional"
                        open={pick === e.key} onClick={() => setPick((p) => (p === e.key ? null : e.key))} />
                    </div>
                  </>
                ) : (
                  <>
                    <Target label="Minutes" value={e.duration} onChange={(v) => patch(e.key, { duration: v })} placeholder="Optional" />
                    <Target label={`Distance (${dUnit(units)})`} value={e.distance} onChange={(v) => patch(e.key, { distance: v })} placeholder="Optional" />
                  </>
                )}
              </div>
              {pick === e.key && e.kind === "strength" && (
                <div style={{ paddingLeft: 22 }}>
                  <WeightPicker kg={e.kg} unit={unitFor(e.name)} onUnit={(u) => setUnit(e.name, u)} onChange={(kg) => patch(e.key, { kg })}
                    label={`${e.name || "Exercise"} target`} onDone={() => setPick(null)} />
                </div>
              )}
            </div>
          ))}
          <div className="pad" style={{ marginTop: 12 }}>
            <button className="btn btn-block" onClick={() => setExs((xs) => [...xs, blank()])}><Plus size={16} /> Add exercise</button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function Target({ label, value, onChange, integer, placeholder = "–" }: { label: string; value: string; onChange: (v: string) => void; integer?: boolean; placeholder?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="input num"
        inputMode={integer ? "numeric" : "decimal"}
        value={value}
        placeholder={placeholder}
        onChange={(ev) => onChange(ev.target.value.replace(integer ? /\D/g : /[^0-9.,]/g, ""))}
        onFocus={(ev) => ev.target.select()}
      />
    </label>
  );
}
