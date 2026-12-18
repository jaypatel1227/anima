import type { MacroDef, MacroKey } from "../lib/data";

/** One row per tracked macro. Renders nothing when no macros are tracked. */
export function MacroRows({ macros, totals }: { macros: MacroDef[]; totals: Record<MacroKey, number> }) {
  if (!macros.length) return null;
  return (
    <div className="rows" aria-label="Macros">
      {macros.map((m) => {
        const v = totals[m.key];
        const pct = m.target > 0 ? Math.min(v / m.target, 1) : 0;
        const over = m.target > 0 && v > m.target * 1.05;
        return (
          <div className="macro-row" key={m.key}>
            <span className="name">{m.label}</span>
            <div className={`bar thin${over ? " over" : ""}`} role="progressbar" aria-label={m.label} aria-valuenow={Math.round(v)} aria-valuemax={m.target}>
              <i style={{ width: `${pct * 100}%` }} />
            </div>
            <span className="val num">
              {Math.round(v)}
              <span className="of"> / {Math.round(m.target)} g</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
