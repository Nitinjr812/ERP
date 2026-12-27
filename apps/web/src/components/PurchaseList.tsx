import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { api } from "../api";
import { Badge, Skeleton } from "./ui";
import { inp, StateBox } from "./ui/kit";
import { ReportButton, SummaryStrip } from "./ui/report";
import { money, shortDate } from "../lib/format";
import type { ReportTable } from "../lib/exportReport";
import { ROW_CLICK, rowLink } from "../lib/rowLink";

/** The list of purchase bills, shown in the Purchases tab of Billing. */
export default function PurchaseList() {
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["purchases"], queryFn: api.purchases.list });
  const [q, setQ] = useState("");
  const all = data ?? [];
  const rows = all.filter((p) => `${p.no} ${p.supplierName ?? ""} ${p.items.map((i) => i.name).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  const live = all.filter((p) => p.status === "confirmed");
  const total = live.reduce((s, p) => s + p.total, 0), paid = live.reduce((s, p) => s + p.paid, 0), due = live.reduce((s, p) => s + p.outstanding, 0);
  const build = (): ReportTable => ({
    title: "Purchase report", subtitle: `${rows.length} purchases`, columns: ["Purchase", "Date", "Supplier", "Items", "Status", "Total", "Paid", "Due"],
    rows: rows.map((p) => [p.no, shortDate(p.date), p.supplierName ?? "", p.items.map((i) => `${i.name} x${i.qty}`).join(", "), p.status, p.total, p.paid, p.outstanding]),
    moneyCols: [5, 6, 7], photos: rows.map((p) => p.items.find((i) => i.photo)?.photo),
    summary: [["Total purchased", money(total)], ["Paid", money(paid)], ["You will give", money(due)]],
  });
  return (
    <div className="space-y-5">
      <SummaryStrip items={[{ label: "Total purchased", value: money(total) }, { label: "Paid", value: money(paid), tone: "ok" }, { label: "You will give", value: money(due), tone: "bad" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3"><ReportButton build={build} /></div>
      <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" /><input className={`${inp} pl-9`} placeholder="Search by purchase number, supplier or item" aria-label="Search purchases" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {isLoading && <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      {isError && <StateBox kind="error" text="Purchases could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text={all.length ? "No purchase matches." : "No purchases yet. Add one when you buy goods, and the stock updates by itself."} />}
      {rows.length > 0 && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((p) => (
            <li key={p.id} {...rowLink(nav, `/billing/purchase/${p.id}`)} className={`flex items-center justify-between gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex -space-x-2">{p.items.filter((i) => i.photo).slice(0, 3).map((i) => <img key={i.id} src={i.photo} alt="" className="h-10 w-10 rounded-lg border-2 border-surface object-cover" />)}</div>
                <div className="min-w-0"><p className="truncate text-sm font-medium">{p.supplierName}</p><p className="truncate text-xs text-muted">{p.no} · {shortDate(p.date)} · {p.items.length} item{p.items.length === 1 ? "" : "s"}</p></div>
              </div>
              <div className="shrink-0 space-y-1 text-right">
                <p className="text-sm font-semibold tabular-nums">{money(p.total)}</p>
                <div className="flex justify-end gap-1.5">{p.status === "cancelled" ? <Badge tone="bad">Cancelled</Badge> : p.outstanding > 0 ? <Badge tone="warn">Due {money(p.outstanding)}</Badge> : <Badge tone="ok">Paid</Badge>}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
