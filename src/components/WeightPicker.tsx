import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fmtApprox, fmtExact, fromUnit, nearestStop, other, stepFrom, stops, toUnit, type WU } from "../lib/weightUnits";

const SP = 11; // px between stops
const MAX_KG = 1000;
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const buzz = () => {
  try {
    navigator.vibrate?.(3);
  } catch {
    /* unsupported */
  }
};

/** Compact cell showing a stored kg weight: active unit primary, the other beneath. */
export function WeightCell({
  kg,
  unit,
  open,
  label,
  onClick,
  placeholder = "–",
}: {
  kg: number | undefined;
  unit: WU;
  open: boolean;
  label: string;
  onClick: () => void;
  placeholder?: string;
}) {
  const has = kg !== undefined;
  return (
    <button
      type="button"
      className="wcell"
      aria-expanded={open}
      aria-label={`${label}: ${has ? `${fmtExact(toUnit(kg!, unit))} ${unit}` : "not set"}. Edit weight`}
      onClick={onClick}
    >
      <span className="wcell-main num">
        {has ? fmtExact(toUnit(kg!, unit)) : <span className="faint">{placeholder}</span>}
        {has && <span className="wcell-u">{unit}</span>}
      </span>
      {has && kg! > 0 && <span className="wcell-sub num">{fmtApprox(toUnit(kg!, other(unit)))} {other(unit)}</span>}
    </button>
  );
}

/**
 * Horizontal ruler picker for a weight stored in kg.
 * - Steps in the active unit (lb: 2.5 < 40, 5 ≥ 40; kg: 1.25 < 20, 2.5 ≥ 20); toggle switches unit.
 * - Touch: native scroll with momentum + snap. Mouse: drag with inertia, wheel.
 * - Both readouts update live while the ruler moves; the value commits when it settles.
 * - Tap the number to type an exact value in the active unit (not forced to the grid).
 * - Keyboard: ←/→ (↑/↓) one stop, PgUp/PgDn four, Home/End. role=slider with aria-valuetext.
 */
export function WeightPicker({
  kg,
  fallbackKg,
  unit,
  onUnit,
  onChange,
  label,
  onDone,
}: {
  kg: number | undefined;
  fallbackKg?: number;
  unit: WU;
  onUnit: (u: WU) => void;
  onChange: (kg: number | undefined) => void;
  label: string;
  onDone?: () => void;
}) {
  const xs = useMemo(() => stops(unit), [unit]);
  const ruler = useRef<HTMLDivElement>(null);
  const user = useRef(false); // scroll events are only honoured after user input
  const settle = useRef<number | undefined>(undefined);
  const lastIdx = useRef(-1);
  const drag = useRef<{ x: number; left: number; t: number; v: number; id: number } | null>(null);
  const raf = useRef<number | undefined>(undefined);
  const [live, setLive] = useState<number | undefined>(kg); // kg while moving
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  useEffect(() => setLive(kg), [kg]);

  const value = live;
  const inUnit = value !== undefined ? toUnit(value, unit) : undefined;
  const posIdx = nearestStop(xs, inUnit ?? toUnit(fallbackKg ?? 0, unit));

  // Position the ruler (no user flag: the resulting scroll events are ignored).
  const place = useCallback((i: number, smooth = false) => {
    const el = ruler.current;
    if (!el) return;
    lastIdx.current = i;
    el.scrollTo({ left: i * SP, behavior: smooth && !reduced() ? "smooth" : "auto" });
  }, []);
  useLayoutEffect(() => {
    if (!user.current) place(posIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, kg]);

  const commit = useCallback((v: number | undefined) => {
    setLive(v);
    onChange(v);
  }, [onChange]);

  const onScroll = () => {
    const el = ruler.current;
    if (!el || !user.current) return;
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(el.scrollLeft / SP)));
    if (i !== lastIdx.current) {
      lastIdx.current = i;
      setLive(fromUnit(xs[i], unit));
      buzz();
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      if (drag.current || raf.current) return;
      user.current = false;
      commit(fromUnit(xs[lastIdx.current], unit));
    }, 140);
  };

  const engage = () => {
    user.current = true;
  };
  // Vertical wheel scrubs the ruler (non-passive so the sheet doesn't scroll too).
  useEffect(() => {
    const el = ruler.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      user.current = true;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += Math.sign(e.deltaY) * Math.max(SP, Math.min(Math.abs(e.deltaY), SP * 4));
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // Mouse / pen drag with inertia (touch uses native scrolling).
  const stopInertia = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = undefined;
  };
  const snapNow = () => {
    const el = ruler.current;
    if (!el) return;
    el.classList.remove("dragging");
    const i = Math.max(0, Math.min(xs.length - 1, Math.round(el.scrollLeft / SP)));
    el.scrollTo({ left: i * SP, behavior: reduced() ? "auto" : "smooth" });
    onScroll();
  };
  const onPointerDown = (e: React.PointerEvent) => {
    engage();
    if (e.pointerType === "touch") return;
    const el = ruler.current!;
    stopInertia();
    el.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
    drag.current = { x: e.clientX, left: el.scrollLeft, t: performance.now(), v: 0, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const el = ruler.current!;
    const now = performance.now();
    const dx = e.clientX - d.x;
    d.v = -dx / Math.max(1, now - d.t); // px/ms in scroll direction
    d.t = now;
    d.x = e.clientX;
    el.scrollLeft -= dx;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const el = ruler.current!;
    let v = d.v * 16; // px per frame
    if (reduced() || Math.abs(v) < 0.5) return snapNow();
    const step = () => {
      v *= 0.92;
      el.scrollLeft += v;
      if (Math.abs(v) < 0.4) {
        raf.current = undefined;
        snapNow();
      } else raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  const moveTo = (i: number) => {
    const j = Math.max(0, Math.min(xs.length - 1, i));
    user.current = false;
    place(j, true);
    commit(fromUnit(xs[j], unit));
    buzz();
  };
  const step = (dir: 1 | -1, n = 1) => {
    if (inUnit === undefined) return moveTo(posIdx + (dir > 0 ? n - 1 : -(n - 1)));
    const onGrid = Math.abs(xs[nearestStop(xs, inUnit)] - inUnit) < 1e-6;
    const base = onGrid ? nearestStop(xs, inUnit) + dir : stepFrom(xs, inUnit, dir);
    moveTo(base + dir * (n - 1));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowRight" || k === "ArrowUp") step(1);
    else if (k === "ArrowLeft" || k === "ArrowDown") step(-1);
    else if (k === "PageUp") step(1, 4);
    else if (k === "PageDown") step(-1, 4);
    else if (k === "Home") moveTo(0);
    else if (k === "End") moveTo(xs.length - 1);
    else if (k === "Enter" && onDone) onDone();
    else return;
    e.preventDefault();
  };

  const startTyping = () => {
    setText(inUnit !== undefined ? fmtExact(inUnit) : "");
    setTyping(true);
  };
  const finishTyping = () => {
    setTyping(false);
    const s = text.trim().replace(",", ".");
    if (s === "") return commit(undefined);
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) return;
    const k = Math.min(fromUnit(n, unit), MAX_KG);
    user.current = false;
    commit(k);
  };

  const sec = other(unit);
  const valueText = value !== undefined ? `${fmtExact(toUnit(value, unit))} ${unit === "lb" ? "pounds" : "kilograms"}, about ${fmtApprox(toUnit(value, sec))} ${sec === "lb" ? "pounds" : "kilograms"}` : "not set";

  return (
    <div className="wpick" role="group" aria-label={`${label} weight picker`}>
      <div className="wpick-top">
        <div className="seg wpick-units" role="group" aria-label="Picker unit">
          {(["lb", "kg"] as const).map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => { user.current = false; onUnit(u); }}>{u}</button>
          ))}
        </div>
        <div className="wpick-read">
          {typing ? (
            <div className="wpick-type">
              <input
                className="input num"
                autoFocus
                inputMode="decimal"
                enterKeyHint="done"
                aria-label={`${label} weight in ${unit}`}
                value={text}
                onChange={(e) => setText(e.target.value.replace(/[^0-9.,]/g, ""))}
                onFocus={(e) => e.target.select()}
                onBlur={finishTyping}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTyping(false); }
                }}
              />
              <span className="wpick-u">{unit}</span>
            </div>
          ) : (
            <button type="button" className="wpick-num num" onClick={startTyping} aria-label={`${valueText}. Tap to type a weight`}>
              {inUnit !== undefined ? fmtExact(inUnit) : <span className="faint">–</span>}
              <span className="wpick-u">{unit}</span>
            </button>
          )}
          <div className="wpick-sec num" aria-hidden="true">
            {value !== undefined ? `${fmtApprox(toUnit(value, sec))} ${sec}` : "tap to type"}
          </div>
        </div>
        {onDone ? <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Done</button> : <span style={{ width: 56 }} />}
      </div>

      <div className="wpick-ruler-wrap">
        <button type="button" className="icon-btn wpick-step" aria-label={`Decrease ${label} weight`} onClick={() => step(-1)}><Minus size={15} /></button>
        <div className="wpick-ruler-box">
          <div
            ref={ruler}
            className="wpick-ruler"
            role="slider"
            tabIndex={0}
            aria-label={`${label} weight`}
            aria-valuemin={0}
            aria-valuemax={xs[xs.length - 1]}
            aria-valuenow={inUnit !== undefined ? Math.round(inUnit * 100) / 100 : undefined}
            aria-valuetext={valueText}
            onScroll={onScroll}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onTouchStart={engage}
            onKeyDown={onKeyDown}
          >
            <div className="wpick-track">
              {xs.map((v, i) => {
                const major = i % 4 === 0;
                return (
                  <span key={v} className={`wtick${major ? " major" : i % 2 === 0 ? " mid" : ""}`}>
                    {major && (
                      <span className="wtick-l num">
                        {fmtExact(v)}
                        <span className="wtick-s">{fmtApprox(toUnit(fromUnit(v, unit), sec))}</span>
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
          <span className="wpick-needle" aria-hidden="true" />
        </div>
        <button type="button" className="icon-btn wpick-step" aria-label={`Increase ${label} weight`} onClick={() => step(1)}><Plus size={15} /></button>
      </div>
    </div>
  );
}
