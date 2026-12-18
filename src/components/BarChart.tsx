/** Static column chart (calm: no motion). Bars scale to the max value; zero bars show a hairline. */
export function BarChart({
  items,
  format,
  height = 120,
  label,
  highlightLast,
}: {
  items: { label: string; value: number; title?: string }[];
  format: (v: number) => string;
  height?: number;
  label: string;
  highlightLast?: boolean;
}) {
  const max = Math.max(...items.map((i) => i.value), 0) || 1;
  const peak = items.reduce((b, it, i) => (it.value > items[b].value ? i : b), 0);
  return (
    <figure className="bars" aria-label={label} style={{ margin: 0 }}>
      <div className="bars-plot" style={{ height }} role="list">
        {items.map((it, i) => (
          <div key={i} className="bars-col" role="listitem" aria-label={`${it.title ?? it.label}: ${format(it.value)}`} title={`${it.title ?? it.label}: ${format(it.value)}`}>
            {i === peak && it.value > 0 && <span className="bars-peak num">{format(it.value)}</span>}
            <i
              className={`${it.value === 0 ? "zero" : ""}${highlightLast && i === items.length - 1 ? " last" : ""}`}
              style={{ height: it.value ? `${Math.max(3, (it.value / max) * 100)}%` : undefined }}
            />
          </div>
        ))}
      </div>
      <div className="bars-x" aria-hidden="true">
        {items.map((it, i) => (
          <span key={i}>{it.label}</span>
        ))}
      </div>
    </figure>
  );
}

/** Horizontal share rows (label · bar · value). */
export function ShareRows({ items, format }: { items: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(...items.map((i) => i.value), 0) || 1;
  return (
    <div className="share-rows">
      {items.map((it) => (
        <div key={it.label} className="share-row">
          <span className="share-l">{it.label}</span>
          <span className="share-bar"><i style={{ width: `${Math.max(2, (it.value / max) * 100)}%` }} /></span>
          <span className="share-v num">{format(it.value)}{it.sub && <span className="share-sub">{it.sub}</span>}</span>
        </div>
      ))}
    </div>
  );
}
