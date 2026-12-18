import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { addDays, relLabel, todayISO } from "../lib/date";

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  block,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label?: string;
  block?: boolean;
}) {
  return (
    <div className={`seg${block ? " block" : ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

export function DateSwitch({ date, onChange, compact }: { date: string; onChange: (d: string) => void; compact?: boolean }) {
  const atToday = addDays(date, 1) > todayISO();
  return (
    <div className="date-switch">
      <button className="icon-btn" aria-label="Previous day" onClick={() => onChange(addDays(date, -1))}>
        <ChevronLeft size={16} />
      </button>
      <label className={`label${compact ? " compact" : ""}`} title="Pick a date">
        {compact ? <CalendarDays size={15} /> : relLabel(date)}
        <input type="date" aria-label="Pick a date" value={date} max={todayISO()} onChange={(e) => e.target.value && onChange(e.target.value)} />
      </label>
      <button className="icon-btn" aria-label="Next day" disabled={atToday} onClick={() => onChange(addDays(date, 1))}>
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

export function NumField({
  label,
  value,
  onChange,
  suffix,
  placeholder,
  autoFocus,
  inputClass = "input",
  integer,
  onEnter,
  bare,
}: {
  bare?: boolean;
  label?: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  placeholder?: string;
  autoFocus?: boolean;
  inputClass?: string;
  integer?: boolean;
  onEnter?: () => void;
}) {
  const input = (
    <div className="input-wrap">
      <input
        className={inputClass}
        inputMode={integer ? "numeric" : "decimal"}
        pattern={integer ? "[0-9]*" : undefined}
        type="text"
        enterKeyHint={onEnter ? "done" : undefined}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value.replace(integer ? /\D/g : /[^0-9.,]/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        onFocus={(e) => e.target.select()}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
  if (!label || bare) return input;
  return (
    <label className="field">
      <span>{label}</span>
      {input}
    </label>
  );
}
