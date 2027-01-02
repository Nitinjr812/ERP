import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../lib/permissions";
import { exportExcel, exportPdf, printReport, type ReportTable } from "../../lib/exportReport";
import { btnG, inp } from "./kit";
import { useToast } from "./toast";

export type Tone = "ok" | "bad" | "warn";
const color: Record<Tone, string> = { ok: "var(--ok)", bad: "var(--bad)", warn: "var(--warn)" };

/** Khata-style totals card shown at the top of a list page. */
export function SummaryStrip({ items, reportsTo }: { items: { label: string; value: string; tone?: Tone }[]; reportsTo?: string }) {
  const cols = items.length >= 4 ? "md:grid-cols-4" : items.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  return (
    <section className="glass rounded-2xl border p-4" aria-label="Summary">
      <div className={`grid grid-cols-2 gap-y-4 ${cols}`}>
        {items.map((i) => (
          <div key={i.label} className="min-w-0 border-l border-border px-2 first:border-l-0 sm:px-4">
            <p className="text-xs text-muted">{i.label}</p>
            <p className="mt-1 text-base font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-xl" style={i.tone ? { color: color[i.tone] } : undefined}>{i.value}</p>
          </div>
        ))}
      </div>
      {reportsTo && <Link to={reportsTo} className="mt-4 inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-surface-2">View reports</Link>}
    </section>
  );
}

const MODES: Record<string, string> = { az: "A → Z", za: "Z → A", high: "Highest amount", low: "Lowest amount", new: "Newest first" };
export function SortSelect({ value, onChange, modes = ["az", "za", "high", "low"] }: { value: string; onChange: (v: string) => void; modes?: string[] }) {
  return (
    <label className="relative inline-flex items-center">
      <ArrowUpDown size={15} className="pointer-events-none absolute left-3 text-muted" />
      <select aria-label="Sort" className={`${inp} h-10 w-auto pl-9 pr-3`} value={value} onChange={(e) => onChange(e.target.value)}>
        {modes.map((m) => <option key={m} value={m}>{MODES[m]}</option>)}
      </select>
    </label>
  );
}

export function sortBy<T>(rows: T[], mode: string, name: (r: T) => string, amount?: (r: T) => number, date?: (r: T) => string): T[] {
  const a = [...rows];
  if (mode === "za") return a.sort((x, y) => name(y).localeCompare(name(x)));
  if (mode === "high" && amount) return a.sort((x, y) => amount(y) - amount(x));
  if (mode === "low" && amount) return a.sort((x, y) => amount(x) - amount(y));
  if (mode === "new" && date) return a.sort((x, y) => date(y).localeCompare(date(x)));
  return a.sort((x, y) => name(x).localeCompare(name(y)));
}

/** Downloads exactly what is on screen: Excel, PDF or print. */
export function ReportButton({ build, label = "Download report" }: { build: () => ReportTable; label?: string }) {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const { toast } = useToast();
  if (!can(user?.role, "reports.export")) return null;
  const run = async (kind: "xlsx" | "pdf" | "print") => {
    setOpen(false);
    try {
      const t = build();
      if (kind === "xlsx") await exportExcel(t); else if (kind === "pdf") await exportPdf(t); else printReport(t);
    } catch (e) { toast(e instanceof Error ? e.message : "The report could not be created.", "bad"); }
  };
  const item = "flex h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-surface-2";
  return (
    <div className="relative">
      <button className={btnG} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}><Download size={15} />{label}</button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="glass-strong absolute left-0 z-50 mt-2 w-52 rounded-xl border p-1.5 shadow-lg md:left-auto md:right-0">
            <button role="menuitem" className={item} onClick={() => run("xlsx")}><FileSpreadsheet size={16} />Excel (.xlsx)</button>
            <button role="menuitem" className={item} onClick={() => run("pdf")}><FileText size={16} />PDF</button>
            <button role="menuitem" className={item} onClick={() => run("print")}><Printer size={16} />Print</button>
          </div>
        </>
      )}
    </div>
  );
}
