import { motion, useReducedMotion } from "framer-motion";
import { useMemo, useState } from "react";
import { fromISO, shortDate } from "../lib/date";

export type Pt = { date: string; value: number };

/** Exponentially-smoothed trend (like Hacker's Diet), time-aware. */
export function trend(points: Pt[], alpha = 0.1): Pt[] {
  if (!points.length) return [];
  const out: Pt[] = [];
  let t = points[0].value;
  let prev = fromISO(points[0].date).getTime();
  for (const p of points) {
    const days = Math.max(1, (fromISO(p.date).getTime() - prev) / 86400000);
    const a = 1 - Math.pow(1 - alpha, days);
    t = t + a * (p.value - t);
    prev = fromISO(p.date).getTime();
    out.push({ date: p.date, value: t });
  }
  return out;
}

function smoothPath(xy: [number, number][]) {
  if (xy.length < 2) return xy.length ? `M${xy[0][0]},${xy[0][1]}` : "";
  let d = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 0; i < xy.length - 1; i++) {
    const [x0, y0] = xy[i - 1] ?? xy[i];
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[i + 1];
    const [x3, y3] = xy[i + 2] ?? xy[i + 1];
    const t = 0.18;
    d += ` C${x1 + (x2 - x0) * t},${y1 + (y2 - y0) * t} ${x2 - (x3 - x1) * t},${y2 - (y3 - y1) * t} ${x2},${y2}`;
  }
  return d;
}

export function LineChart({
  points,
  from,
  to,
  height = 200,
  format = (v: number) => v.toFixed(1),
  showTrend = true,
  goal,
  bare,
  color = "var(--accent)",
}: {
  color?: string;
  points: Pt[];
  from: string;
  to: string;
  height?: number;
  format?: (v: number) => string;
  showTrend?: boolean;
  goal?: number;
  bare?: boolean;
}) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const padL = bare ? 4 : 8, padR = bare ? 4 : 44, padT = bare ? 6 : 14, padB = bare ? 6 : 24;
  const t0 = fromISO(from).getTime();
  const t1 = Math.max(fromISO(to).getTime(), t0 + 86400000);
  const tr = useMemo(() => (showTrend ? trend(points) : []), [points, showTrend]);
  const vals = [...points.map((p) => p.value), ...tr.map((p) => p.value), ...(goal !== undefined ? [goal] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  const span = Math.max(hi - lo, Math.abs(hi) * 0.02, 1);
  lo -= span * 0.2; hi += span * 0.2;
  const x = (d: string) => padL + ((fromISO(d).getTime() - t0) / (t1 - t0)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const raw: [number, number][] = points.map((p) => [x(p.date), y(p.value)]);
  const trendXY: [number, number][] = tr.map((p) => [x(p.date), y(p.value)]);
  const line = showTrend ? trendXY : raw;
  const linePath = smoothPath(line);
  const ticks = [lo + (hi - lo) * 0.2, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.8];
  const xTicks = [from, to];

  return (
    <div style={{ position: "relative" }}>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        style={{ height: H }}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (!points.length) return;
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          raw.forEach(([rx], i) => { if (Math.abs(rx - px) < Math.abs(raw[best][0] - px)) best = i; });
          setHover(best);
        }}
      >
        {!bare && ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        {goal !== undefined && (
          <line x1={padL} x2={W - padR} y1={y(goal)} y2={y(goal)} stroke="var(--text-2)" strokeOpacity={0.7} vectorEffect="non-scaling-stroke" strokeDasharray="4 4" />
        )}
        {line.length > 1 && (
          <motion.path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={bare ? 1.5 : 2}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: reduce ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
        {hover !== null && raw[hover] && (
          <line x1={raw[hover][0]} x2={raw[hover][0]} y1={padT} y2={H - padB} stroke="var(--line-2)" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {/* dots + labels in HTML so they don't stretch */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
        {raw.map(([px, py], i) => (
          <span
            key={i}
            style={{
              position: "absolute",
              left: `${(px / W) * 100}%`,
              top: py,
              width: hover === i ? 8 : bare ? 0 : showTrend ? 4 : 5,
              height: hover === i ? 8 : bare ? 0 : showTrend ? 4 : 5,
              transform: "translate(-50%,-50%)",
              borderRadius: 99,
              background: hover === i ? "var(--text)" : showTrend ? "var(--text-3)" : "var(--accent)",
              opacity: showTrend && hover !== i ? 0.8 : 1,
              transition: "all .15s",
            }}
          />
        ))}
        {!bare && ticks.map((t, i) => (
          <span key={i} className="faint" style={{ position: "absolute", right: 0, top: y(t) - 8, fontSize: 11, fontVariantNumeric: "tabular-nums" }}>
            {format(t)}
          </span>
        ))}
        {!bare && xTicks.map((d, i) => (
          <span key={d + i} className="faint" style={{ position: "absolute", bottom: 0, [i ? "right" : "left"]: i ? padR : 0, fontSize: 11 } as React.CSSProperties}>
            {shortDate(d)}
          </span>
        ))}
        {hover !== null && points[hover] && (
          <div
            style={{
              position: "absolute",
              left: `clamp(0px, calc(${(raw[hover][0] / W) * 100}% - 60px), calc(100% - 120px))`,
              top: -6,
              width: 120,
              textAlign: "center",
              fontSize: 12,
              fontWeight: 500,
              fontVariantNumeric: "tabular-nums",
              background: "#171821",
              border: "1px solid var(--line-2)",
              color: "var(--text)",
              borderRadius: 6,
              padding: "3px 8px",
            }}
          >
            {format(points[hover].value)} · {shortDate(points[hover].date)}
          </div>
        )}
      </div>
    </div>
  );
}
