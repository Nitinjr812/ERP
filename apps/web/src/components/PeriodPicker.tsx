import { today, type Period } from "../lib/khata";
import { inp } from "./ui/kit";

const month = (back: number): Period => {
  const [y, m] = today().split("-").map(Number);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(new Date(Date.UTC(y, m - 1 - back, 1))), to: iso(new Date(Date.UTC(y, m - back, 0))) };
};

/** The dates a download covers. */
export default function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const presets: [string, Period][] = [["All", { from: "", to: "" }], ["Today", { from: today(), to: today() }], ["This month", month(0)], ["Last month", month(1)]];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {presets.map(([l, p]) => {
          const on = p.from === value.from && p.to === value.to;
          return <button type="button" key={l} aria-pressed={on} onClick={() => onChange(p)} className={`h-8 rounded-lg px-3 text-xs font-medium ${on ? "bg-accent text-accent-fg" : "border border-border"}`}>{l}</button>;
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">From<input type="date" className={`${inp} mt-1`} value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
        <label className="text-xs text-muted">To<input type="date" className={`${inp} mt-1`} value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
      </div>
    </div>
  );
}
