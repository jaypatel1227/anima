import { useMutation, useQuery } from "convex/react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../convex/_generated/api";
import { Segmented } from "../components/Controls";
import { LineChart, trend } from "../components/LineChart";
import { useProfile } from "../lib/data";
import { addDays, relLabel, shortDate, todayISO } from "../lib/date";
import { useApp } from "../lib/state";
import { fmtW, kgTo, parseNum, round, toKg, wUnit } from "../lib/units";

type Range = "7" | "30" | "90";
const signed = (n: number, d = 1) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(d)}`;

export function Weight() {
  const profile = useProfile();
  const u = profile.units;
  const { toast } = useApp();
  const today = todayISO();
  const [range, setRange] = useState<Range>("30");
  const from = addDays(today, -(Number(range) - 1));
  const all = useQuery(api.weight.between, { from: addDays(today, -365), to: today });
  const log = useMutation(api.weight.log);
  const remove = useMutation(api.weight.remove);
  const [val, setVal] = useState("");
  const [date, setDate] = useState(today);
  const latest = all?.length ? all[all.length - 1] : undefined;

  useEffect(() => {
    if (latest && val === "") setVal(fmtW(u, latest.weightKg).replace(/,/g, ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?._id, u]);

  const inRange = useMemo(() => (all ?? []).filter((w) => w.date >= from), [all, from]);
  const pts = inRange.map((w) => ({ date: w.date, value: kgTo(u, w.weightKg) }));
  const trendAll = useMemo(() => trend((all ?? []).map((w) => ({ date: w.date, value: kgTo(u, w.weightKg) }))), [all, u]);
  const trendNow = trendAll.length ? trendAll[trendAll.length - 1].value : undefined;
  const trendStart = trendAll.filter((p) => p.date >= from)[0]?.value;
  const change = trendNow !== undefined && trendStart !== undefined && inRange.length > 1 ? trendNow - trendStart : undefined;
  const goal = profile.goalWeightKg !== undefined ? kgTo(u, profile.goalWeightKg) : undefined;
  const toGoal = goal !== undefined && trendNow !== undefined ? trendNow - goal : undefined;

  const step = (d: number) => {
    const n = parseNum(val) ?? (latest ? kgTo(u, latest.weightKg) : u === "imperial" ? 170 : 77);
    setVal(String(round(n + d, 1)));
  };
  const submit = async () => {
    const n = parseNum(val);
    if (n === undefined) return;
    try {
      await log({ date, weightKg: toKg(u, n) });
      toast(`Logged ${n} ${wUnit(u)}`);
    } catch (e) {
      const d = (e as { data?: unknown }).data;
      toast(typeof d === "string" ? d : "Couldn’t save");
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1 className="page-title">Weight</h1>
          <div className="page-sub">{latest ? `Last weigh-in ${relLabel(latest.date).toLowerCase()}` : "No weigh-ins yet"}</div>
        </div>
      </header>

      <div className="cols">
        <div className="col">
          <section className="section" aria-label="Log weight">
            <div className="section-head">
              <h2 className="section-title">Log weigh-in</h2>
              <input type="date" className="input" style={{ width: "auto", height: 32, fontSize: 13 }} value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
            </div>
            <div className="pad vstack" style={{ gap: 8 }}>
              <div className="hstack" style={{ gap: 8 }}>
                <button className="btn btn-lg" style={{ width: 48, padding: 0 }} aria-label="Decrease" onClick={() => step(-0.2)}><Minus size={16} /></button>
                <div className="input-wrap" style={{ flex: 1 }}>
                  <input className="input input-lg num" style={{ height: 48, textAlign: "center" }} inputMode="decimal" value={val} placeholder={u === "imperial" ? "170.0" : "77.0"}
                    onChange={(e) => setVal(e.target.value.replace(/[^0-9.,]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit()} aria-label={`Weight in ${wUnit(u)}`} />
                  <span className="suffix">{wUnit(u)}</span>
                </div>
                <button className="btn btn-lg" style={{ width: 48, padding: 0 }} aria-label="Increase" onClick={() => step(0.2)}><Plus size={16} /></button>
              </div>
              <button className="btn btn-primary btn-lg btn-block" disabled={parseNum(val) === undefined} onClick={submit}>Save weight</button>
              {latest?.date === date && <p className="xs faint">Saving again replaces {relLabel(date).toLowerCase()}’s entry.</p>}
            </div>
          </section>

          <section className="section panel" aria-label="Trend">
            <div className="stats">
              <div><div className="k">Latest</div><div className="v num">{latest ? fmtW(u, latest.weightKg) : "–"}<span className="u">{wUnit(u)}</span></div></div>
              <div><div className="k">Trend</div><div className="v num">{trendNow !== undefined ? trendNow.toFixed(1) : "–"}<span className="u">{wUnit(u)}</span></div></div>
              {goal !== undefined && <div><div className="k">To goal</div><div className="v num">{toGoal !== undefined ? Math.abs(toGoal).toFixed(1) : "–"}<span className="u">{wUnit(u)}</span></div></div>}
            </div>
          </section>
        </div>

        <div className="col">
          <section className="section" aria-label="Weight chart">
            <div className="section-head">
              <h2 className="section-title">
                {change !== undefined ? <><span className="num" style={{ color: "var(--text)" }}>{signed(change)} {wUnit(u)}</span> over {range} days</> : "Trend"}
              </h2>
              <Segmented value={range} onChange={setRange} label="Range" options={[{ value: "7", label: "7D" }, { value: "30", label: "30D" }, { value: "90", label: "90D" }]} />
            </div>
            {pts.length > 0 ? (
              <>
                <div className="chart-wrap" style={{ marginTop: 8 }}>
                  <LineChart key={range + u} points={pts} from={from} to={today} height={220} goal={goal} format={(v) => v.toFixed(1)} />
                </div>
                <div className="legend">
                  <span><i />Smoothed trend</span>
                  <span><i className="dot" />Weigh-ins</span>
                  {goal !== undefined && <span><i className="dash" />Goal {goal.toFixed(1)}</span>}
                </div>
              </>
            ) : (
              <div className="rows" style={{ marginTop: 8 }}>
                <div className="empty-line">{all?.length ? "No weigh-ins in this range." : "Weigh in a few mornings a week; the smoothed line filters out day-to-day water swings."}</div>
              </div>
            )}
          </section>

          {all && all.length > 0 && (
            <section className="section" aria-label="History">
              <div className="section-head"><h2 className="section-title">History</h2><span className="section-meta num">{all.length} entries</span></div>
              <div className="rows">
                {[...all].reverse().slice(0, 30).map((w, i, arr) => {
                  const prev = arr[i + 1];
                  const d = prev ? kgTo(u, w.weightKg - prev.weightKg) : undefined;
                  return (
                    <div key={w._id} className="row-item" style={{ minHeight: 44 }}>
                      <span className="row-time row-date">{shortDate(w.date)}</span>
                      <span className="row-main small muted num">{d !== undefined ? signed(d) : ""}</span>
                      <span className="row-value num">{fmtW(u, w.weightKg)}<span className="u">{wUnit(u)}</span></span>
                      <button className="icon-btn" aria-label={`Delete ${w.date}`} onClick={() => remove({ id: w._id })}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
