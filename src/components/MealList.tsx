import { MEALS, clock, entryName, macroLine, type FoodEntry, type MacroDef } from "../lib/data";

/**
 * The day's food log as hairline rows, grouped by meal. Only meals with
 * entries get a group header; unnamed quick adds read "Quick add".
 */
export function LogList({
  entries,
  macros,
  onEdit,
  emptyText = "Nothing logged yet.",
}: {
  entries: FoodEntry[];
  macros: MacroDef[];
  onEdit: (e: FoodEntry) => void;
  emptyText?: string;
}) {
  if (entries.length === 0) return <div className="rows"><div className="empty-line">{emptyText}</div></div>;
  return (
    <div>
      {MEALS.map((m) => {
        const items = entries.filter((e) => e.meal === m.id).sort((a, b) => a.createdAt - b.createdAt);
        if (!items.length) return null;
        const total = items.reduce((s, e) => s + e.kcal, 0);
        return (
          <section key={m.id} aria-label={m.label}>
            <div className="group-head">
              <span>{m.label}</span>
              <span className="num">{Math.round(total).toLocaleString()}</span>
            </div>
            <div className="rows">
              {items.map((e) => {
                const sub = [e.grams ? `${Math.round(e.grams)} g` : null, e.brand, macroLine(e, macros)].filter(Boolean).join(" · ");
                return (
                  <button key={e._id} className="row-item meal-entry" onClick={() => onEdit(e)} aria-label={`${entryName(e)}, ${Math.round(e.kcal)} kcal`}>
                    <span className="row-time">{clock(e.createdAt)}</span>
                    <span className="row-main">
                      <div className={`row-title${e.name ? "" : " dim"}`}>{entryName(e)}</div>
                      {sub && <div className="row-sub">{sub}</div>}
                    </span>
                    <span className="row-value num">
                      {Math.round(e.kcal).toLocaleString()}
                      <span className="u">kcal</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
