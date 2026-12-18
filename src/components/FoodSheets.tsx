import { useAction, useMutation, useQuery } from "convex/react";
import { Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import {
  MEALS,
  enabledMacros,
  entryName,
  guessMeal,
  macroLine,
  scale,
  useProfile,
  type FoodEntry,
  type FoodHit,
  type MacroDef,
  type MacroKey,
  type Meal,
} from "../lib/data";
import { parseNum } from "../lib/units";
import { useApp } from "../lib/state";
import { NumField, Segmented } from "./Controls";
import { Sheet } from "./Sheet";

const mealOpts = MEALS.map((m) => ({ value: m.id, label: m.label }));
const mealLabel = (m: Meal) => MEALS.find((x) => x.id === m)!.label;

export function MealPicker({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  return <Segmented value={value} onChange={onChange} options={mealOpts} label="Meal" block />;
}

type MacroDraft = Record<MacroKey, string>;
const emptyMacros: MacroDraft = { protein: "", carbs: "", fat: "" };

function MacroInputs({ macros, value, onChange, onEnter }: { macros: MacroDef[]; value: MacroDraft; onChange: (v: MacroDraft) => void; onEnter?: () => void }) {
  if (!macros.length) return null;
  return (
    <div className="form-grid" style={{ gridTemplateColumns: `repeat(${macros.length}, minmax(0, 1fr))` }}>
      {macros.map((m) => (
        <NumField key={m.key} label={`${m.label} (optional)`} value={value[m.key]} onChange={(v) => onChange({ ...value, [m.key]: v })} suffix="g" placeholder="0" onEnter={onEnter} />
      ))}
    </div>
  );
}

/* ───────────── Quick add: the primary way to log ───────────── */
export function QuickAddForm({ date, onAdded, autoFocus, inline }: { date: string; onAdded?: () => void; autoFocus?: boolean; inline?: boolean }) {
  const add = useMutation(api.food.add);
  const profile = useProfile();
  const macros = enabledMacros(profile);
  const { toast } = useApp();
  const [kcal, setKcal] = useState("");
  const [label, setLabel] = useState("");
  const [m, setM] = useState<MacroDraft>(emptyMacros);
  const [meal, setMeal] = useState<Meal>(guessMeal);
  const [busy, setBusy] = useState(false);
  const n = parseNum(kcal);
  const valid = n !== undefined && n > 0 && n < 20000;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const macroVals: Partial<Record<MacroKey, number>> = {};
      for (const d of macros) {
        const x = parseNum(m[d.key]);
        if (x !== undefined) macroVals[d.key] = x;
      }
      await add({ date, meal, name: label.trim() || undefined, kcal: Math.round(n!), ...macroVals, source: "quick" });
      toast(`${label.trim() || "Quick add"} · ${Math.round(n!)} kcal`);
      setKcal("");
      setLabel("");
      setM(emptyMacros);
      onAdded?.();
    } finally {
      setBusy(false);
    }
  };

  const kcalField = <NumField label="Calories" value={kcal} onChange={setKcal} suffix="kcal" placeholder="0" inputClass={`input num ${inline ? "input-lg" : "input-xl"}`} integer autoFocus={autoFocus} onEnter={submit} />;
  const labelField = (
    <label className="field">
      <span>Label (optional)</span>
      <input className={`input${inline ? " input-lg" : ""}`} style={inline ? { fontSize: 15, fontWeight: 400 } : undefined} value={label} placeholder="e.g. Lunch out" onChange={(e) => setLabel(e.target.value)} maxLength={120} enterKeyHint="done" />
    </label>
  );
  const mealField = (
    <div className="field">
      <span>Meal</span>
      <MealPicker value={meal} onChange={setMeal} />
    </div>
  );
  const button = (
    <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={!valid || busy}>
      {valid ? `Add ${Math.round(n!).toLocaleString()} kcal to ${mealLabel(meal)}` : "Add"}
    </button>
  );
  const onSubmit = (e: React.FormEvent) => { e.preventDefault(); void submit(); };

  if (inline)
    return (
      <form className="qa-inline" onSubmit={onSubmit}>
        {kcalField}
        {labelField}
        {macros.length > 0 && <div className="qa-macros"><MacroInputs macros={macros} value={m} onChange={setM} onEnter={submit} /></div>}
        <div className="qa-foot">{mealField}{button}</div>
      </form>
    );
  return (
    <form className="vstack" style={{ gap: 12 }} onSubmit={onSubmit}>
      {kcalField}
      {labelField}
      <MacroInputs macros={macros} value={m} onChange={setM} onEnter={submit} />
      {mealField}
      {button}
    </form>
  );
}

/* ───────────── Food search + recent (secondary) ───────────── */
export function FoodSearch({ date, onAdded }: { date: string; onAdded?: () => void }) {
  const search = useAction(api.food.search);
  const add = useMutation(api.food.add);
  const recent = useQuery(api.food.recent);
  const profile = useProfile();
  const macros = enabledMacros(profile);
  const { toast } = useApp();
  const [meal, setMeal] = useState<Meal>(guessMeal);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<FoodHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<FoodHit | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits(null);
      setErr(null);
      setLoading(false);
      return;
    }
    const my = ++seq.current;
    const t = window.setTimeout(async () => {
      setLoading(true);
      setErr(null);
      try {
        const r = await search({ q: term });
        if (my === seq.current) setHits(r);
      } catch (e) {
        if (my === seq.current) setErr(errMsg(e, "Search is unavailable right now. Use quick add."));
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [q, search]);

  const items = useMemo(() => {
    if (!recent) return [];
    const seen = new Set<string>();
    return [...recent.frequent, ...recent.recent].filter((r) => {
      const k = `${r.name}|${r.kcal}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 12);
  }, [recent]);

  const readd = async (r: (typeof items)[number]) => {
    const { key: _k, count: _c, createdAt: _ca, meal: _m, ...rest } = r;
    await add({ ...rest, date, meal });
    toast(`Added ${r.name}`);
    onAdded?.();
  };

  return (
    <div className="vstack" style={{ gap: 12 }}>
      <div className="pad vstack" style={{ gap: 12 }}>
        <div className="input-wrap">
          <span className="prefix">{loading ? <span className="spinner" /> : <Search size={16} />}</span>
          <input className="input has-prefix" placeholder="Search foods or a barcode" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" enterKeyHint="search" />
        </div>
        <MealPicker value={meal} onChange={setMeal} />
      </div>

      {err && <div className="pad error">{err}</div>}

      {hits === null && !err && (
        <section>
          <div className="section-head"><h3 className="section-title">Recent</h3><span className="section-meta">Tap to add again</span></div>
          <div className="rows">
            {items.length === 0 && <div className="empty-line">Foods you log by name show up here.</div>}
            {items.map((r) => (
              <button key={r.key} className="row-item" onClick={() => readd(r)} aria-label={`Add ${r.name}, ${Math.round(r.kcal)} kcal`}>
                <span className="row-main">
                  <div className="row-title">{r.name}</div>
                  <div className="row-sub">{[r.grams ? `${Math.round(r.grams)} g` : null, r.brand, macroLine(r, macros)].filter(Boolean).join(" · ") || "Quick add"}</div>
                </span>
                <span className="row-value num">{Math.round(r.kcal)}<span className="u">kcal</span></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {hits && (
        <section>
          <div className="section-head"><h3 className="section-title">Results</h3><span className="section-meta">kcal per 100 g</span></div>
          <div className="rows">
            {hits.length === 0 && <div className="empty-line">Nothing found for “{q}”.</div>}
            {hits.map((h, i) => (
              <button key={h.code + i} className="row-item" onClick={() => setPicked(h)}>
                <span className="thumb">{h.image && <img src={h.image} alt="" loading="lazy" />}</span>
                <span className="row-main">
                  <div className="row-title">{h.name}</div>
                  <div className="row-sub">
                    {[h.brand, h.servingG ? `${Math.round(scale(h.per100, h.servingG).kcal)} kcal / serving` : null].filter(Boolean).join(" · ") || "Open Food Facts"}
                  </div>
                </span>
                <span className="row-value num">{Math.round(h.per100.kcal)}</span>
              </button>
            ))}
          </div>
          {hits.length > 0 && <p className="foot-note">Nutrition data from Open Food Facts.</p>}
        </section>
      )}

      <PortionSheet hit={picked} date={date} meal={meal} macros={macros} onClose={() => setPicked(null)} onAdded={() => { setPicked(null); setQ(""); onAdded?.(); }} />
    </div>
  );
}

function errMsg(e: unknown, fallback: string) {
  const d = (e as { data?: unknown })?.data;
  return typeof d === "string" ? d : fallback;
}

/* ───────────── Portion picker for a search hit ───────────── */
function PortionSheet({
  hit,
  date,
  meal: initialMeal,
  macros,
  onClose,
  onAdded,
}: {
  hit: FoodHit | null;
  date: string;
  meal: Meal;
  macros: MacroDef[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const add = useMutation(api.food.add);
  const { toast } = useApp();
  const [grams, setGrams] = useState("100");
  const [meal, setMeal] = useState(initialMeal);
  useEffect(() => {
    if (hit) {
      setGrams(String(hit.servingG ?? 100));
      setMeal(initialMeal);
    }
  }, [hit, initialMeal]);
  const g = parseNum(grams) ?? 0;
  const n = hit ? scale(hit.per100, g) : null;
  const presets = hit ? [...new Set([hit.servingG, 50, 100, 150, 200].filter((x): x is number => !!x))].slice(0, 5) : [];

  const submit = async () => {
    if (!hit || !n || g <= 0) return;
    // Macros are stored whenever the source has them, tracked or not.
    await add({
      date, meal, name: hit.name, brand: hit.brand, grams: g,
      kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat,
      per100: hit.per100, servingG: hit.servingG, source: "off", offCode: hit.code || undefined,
    });
    toast(`Added ${hit.name}`);
    onAdded();
  };

  return (
    <Sheet
      open={!!hit}
      onClose={onClose}
      title="Add food"
      footer={
        <button className="btn btn-primary btn-lg btn-block" disabled={g <= 0} onClick={submit}>
          Add {n ? `${n.kcal.toLocaleString()} kcal` : ""} to {mealLabel(meal)}
        </button>
      }
    >
      {hit && n && (
        <div className="vstack" style={{ gap: 16 }}>
          <div className="pad">
            <div className="strong" style={{ fontSize: 17, lineHeight: 1.3 }}>{hit.name}</div>
            <div className="small muted">
              {[hit.brand, `${Math.round(hit.per100.kcal)} kcal / 100 g`, hit.servingG ? `serving ${hit.servingLabel ?? `${hit.servingG} g`}` : null].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div className="pad vstack" style={{ gap: 8 }}>
            <NumField label="Amount" value={grams} onChange={setGrams} suffix="g" inputClass="input input-lg num" onEnter={submit} />
            <div className="chips">
              {presets.map((p) => (
                <button key={p} className="chip" aria-pressed={g === p} onClick={() => setGrams(String(p))}>
                  {p === hit.servingG ? `1 serving · ${p} g` : `${p} g`}
                </button>
              ))}
            </div>
          </div>
          <div className="stats">
            <div><div className="k">Calories</div><div className="v num">{n.kcal}<span className="u">kcal</span></div></div>
            {macros.map((m) => (
              <div key={m.key}><div className="k">{m.label}</div><div className="v num">{n[m.key] !== undefined ? Math.round(n[m.key]!) : "–"}<span className="u">g</span></div></div>
            ))}
          </div>
          <div className="pad"><MealPicker value={meal} onChange={setMeal} /></div>
        </div>
      )}
    </Sheet>
  );
}

/* ───────────── Edit an entry ───────────── */
export function EditEntrySheet({ entry, onClose }: { entry: FoodEntry | null; onClose: () => void }) {
  const update = useMutation(api.food.update);
  const remove = useMutation(api.food.remove);
  const profile = useProfile();
  const macros = enabledMacros(profile);
  const { toast } = useApp();
  const [grams, setGrams] = useState("");
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [m, setM] = useState<MacroDraft>(emptyMacros);
  const [meal, setMeal] = useState<Meal>("lunch");
  useEffect(() => {
    if (!entry) return;
    setGrams(entry.grams !== undefined ? String(entry.grams) : "");
    setName(entry.name);
    setKcal(String(entry.kcal));
    setM({ protein: entry.protein?.toString() ?? "", carbs: entry.carbs?.toString() ?? "", fat: entry.fat?.toString() ?? "" });
    setMeal(entry.meal);
  }, [entry]);
  if (!entry) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const byGrams = !!entry.per100;
  const g = parseNum(grams) ?? 0;
  const n = byGrams ? scale(entry.per100!, g) : null;
  const save = async () => {
    if (byGrams && n) {
      await update({ id: entry._id, meal, grams: g, kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat });
    } else {
      // Only tracked macros are sent; hidden ones stay as they are in the DB.
      const patch: Partial<Record<MacroKey, number | null>> = {};
      for (const d of macros) patch[d.key] = parseNum(m[d.key]) ?? null;
      await update({ id: entry._id, meal, name, kcal: Math.round(parseNum(kcal) ?? entry.kcal), ...patch });
    }
    toast("Saved");
    onClose();
  };
  const del = async () => {
    await remove({ id: entry._id });
    toast("Removed");
    onClose();
  };
  return (
    <Sheet
      open={!!entry}
      onClose={onClose}
      title={entryName(entry)}
      footer={
        <>
          <button className="btn btn-danger btn-lg" onClick={del} aria-label="Delete entry"><Trash2 size={16} /></button>
          <button className="btn btn-primary btn-lg" style={{ flex: 1 }} onClick={save}>Save</button>
        </>
      }
    >
      <div className="vstack pad" style={{ gap: 12 }}>
        {byGrams ? (
          <>
            <div className="small muted">{[entry.brand, `${Math.round(entry.per100!.kcal)} kcal / 100 g`].filter(Boolean).join(" · ")}</div>
            <NumField label="Amount" value={grams} onChange={setGrams} suffix="g" inputClass="input input-lg num" onEnter={save} />
            {n && (
              <div className="kv">
                <div><div className="v num">{n.kcal}</div><div className="k">kcal</div></div>
                {macros.map((d) => (
                  <div key={d.key}><div className="v num">{n[d.key] !== undefined ? Math.round(n[d.key]!) : "–"}</div><div className="k">g {d.label.toLowerCase()}</div></div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <NumField label="Calories" value={kcal} onChange={setKcal} suffix="kcal" inputClass="input input-xl num" integer onEnter={save} />
            <label className="field">
              <span>Label (optional)</span>
              <input className="input" value={name} placeholder="Quick add" onChange={(e) => setName(e.target.value)} />
            </label>
            <MacroInputs macros={macros} value={m} onChange={setM} />
          </>
        )}
        <div className="field"><span>Meal</span><MealPicker value={meal} onChange={setMeal} /></div>
      </div>
    </Sheet>
  );
}

/* ───────────── Log food sheet: quick add first, search second ───────────── */
export function LogFoodSheet({ open, date, onClose }: { open: boolean; date: string; onClose: () => void }) {
  const [mode, setMode] = useState<"quick" | "search">("quick");
  useEffect(() => {
    if (open) setMode("quick");
  }, [open]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall={mode === "search"}
      title={mode === "quick" ? "Quick add" : "Search foods"}
      headerExtra={
        <button className="link" style={{ marginRight: 8 }} onClick={() => setMode(mode === "quick" ? "search" : "quick")}>
          {mode === "quick" ? "Search foods" : "Quick add"}
        </button>
      }
    >
      {mode === "quick" ? (
        <div className="pad"><QuickAddForm date={date} onAdded={onClose} autoFocus /></div>
      ) : (
        <FoodSearch date={date} onAdded={onClose} />
      )}
    </Sheet>
  );
}
