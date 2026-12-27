import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { REPORTS } from "../lib/reports";
import { inr, type ReportTable } from "../lib/exportReport";
import { money, num } from "../lib/format";
import { Skeleton } from "../components/ui";
import { inp, StateBox } from "../components/ui/kit";
import { ReportButton } from "../components/ui/report";

const TABS: [string, string][] = [["sales", "Sales"], ["customers", "Customers"], ["suppliers", "Suppliers"], ["stock", "Stock"], ["designs", "Designs"]];

export default function Reports() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = TABS.some(([k]) => k === sp.get("tab")) ? sp.get("tab")! : "sales";
  const defs = REPORTS[tab];
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["report-data"], queryFn: api.reports.data });
  const [rid, setRid] = useState(defs[0].id);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cat, setCat] = useState("");
  const [col, setCol] = useState("0");
  const [dir, setDir] = useState<"asc" | "desc">("asc");

  const def = defs.find((d) => d.id === rid) ?? defs[0];
  const built = useMemo(() => (data ? def.build(data) : null), [data, def]);

  if (!can(user?.role, "reports.view")) return <StateBox kind="empty" text="You don't have access to reports." />;

  const cats = built ? [...new Set(built.rows.map((r) => r.cat).filter(Boolean))] as string[] : [];
  const c = Number(col);
  const rows = (built?.rows ?? [])
    .filter((r) => (!cat || r.cat === cat) && (!from || !r.date || r.date >= from) && (!to || !r.date || r.date <= to) && r.cells.join(" ").toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => { const x = a.cells[c], y = b.cells[c]; const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)); return dir === "asc" ? r : -r; });
  const totals = (built?.money ?? []).map((i) => [i, rows.reduce((s, r) => s + (Number(r.cells[i]) || 0), 0)] as const);

  const reset = (fn: () => void) => { fn(); setCat(""); setCol("0"); };
  const build = (): ReportTable => ({
    title: `${TABS.find(([k]) => k === tab)![1]} report: ${def.label}`,
    subtitle: [from || to ? `Period: ${from || "start"} to ${to || "today"}` : "All dates", cat ? `${built?.catLabel ?? "Category"}: ${cat}` : "", q ? `Search: ${q}` : ""].filter(Boolean).join(" · "),
    columns: built!.columns, rows: rows.map((r) => r.cells), moneyCols: built!.money, photos: rows.map((r) => r.photo),
    summary: [["Rows", String(rows.length)], ...totals.map(([i, v]) => [`Total ${built!.columns[i]}`, inr(v)] as [string, string])],
  });

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div><h1 className="text-3xl font-semibold tracking-tight">Reports</h1><p className="text-sm text-muted">Calculated from your live records</p></div>
        {built && <ReportButton build={build} />}
      </header>

      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setSp({ tab: k }); setRid(REPORTS[k][0].id); setCat(""); setCol("0"); }} className={`h-9 shrink-0 rounded-lg px-4 text-sm font-medium ${tab === k ? "bg-accent text-accent-fg" : "glass border"}`}>{l}</button>)}
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <select className={inp} value={def.id} onChange={(e) => reset(() => setRid(e.target.value))} aria-label="Report">{defs.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
        <input className={inp} placeholder="Search in report" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search report" />
        <input className={inp} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input className={inp} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        {cats.length > 0 && <select className={inp} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category filter"><option value="">All {built?.catLabel?.toLowerCase() ?? "categories"}</option>{cats.map((x) => <option key={x}>{x}</option>)}</select>}
        {built && <select className={inp} value={col} onChange={(e) => setCol(e.target.value)} aria-label="Sort by">{built.columns.map((n, i) => <option key={n} value={i}>Sort by {n}</option>)}</select>}
        <select className={inp} value={dir} onChange={(e) => setDir(e.target.value as "asc" | "desc")} aria-label="Order"><option value="asc">A → Z / Low → High</option><option value="desc">Z → A / High → Low</option></select>
      </div>

      {isLoading && <Skeleton className="h-64" />}
      {isError && <StateBox kind="error" text="Report data could not be loaded." onRetry={refetch} />}
      {built && rows.length === 0 && <StateBox kind="empty" text="No rows match these filters." />}
      {built && rows.length > 0 && (
        <div className="glass overflow-x-auto rounded-2xl border">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">{built.columns.map((n, i) => <th key={n} className={`px-4 py-3 font-medium ${built.money.includes(i) ? "text-right" : ""}`}>{n}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n} className="border-t border-border">
                  {r.cells.map((v, i) => <td key={i} className={`px-4 py-2.5 ${typeof v === "number" ? "tabular-nums" : ""} ${built.money.includes(i) ? "text-right" : ""}`}>{typeof v === "number" ? (built.money.includes(i) ? money(v) : num(v)) : v}</td>)}
                </tr>
              ))}
            </tbody>
            {totals.length > 0 && (
              <tfoot><tr className="border-t border-border font-semibold">
                {built.columns.map((n, i) => { const t = totals.find(([x]) => x === i); return <td key={n} className={`px-4 py-3 ${t ? "text-right tabular-nums" : ""}`}>{i === 0 ? `Total (${rows.length})` : t ? money(t[1]) : ""}</td>; })}
              </tr></tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
