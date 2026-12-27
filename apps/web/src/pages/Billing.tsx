import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import PurchaseList from "../components/PurchaseList";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { api } from "../api";
import type { InvoiceRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { inputDate, money, shortDate } from "../lib/format";
import { Badge, Skeleton } from "../components/ui";
import { btnP, inp, StateBox } from "../components/ui/kit";
import { ReportButton, SortSelect, SummaryStrip, sortBy } from "../components/ui/report";
import { inr, type ReportTable } from "../lib/exportReport";

export const statusTone = (i: InvoiceRow) => (i.status === "cancelled" ? "bad" : i.status === "draft" ? "muted" : "ok") as "bad" | "muted" | "ok";
export const payTone = (s: InvoiceRow["payStatus"]) => (s === "Paid" ? "ok" : s === "Partially Paid" ? "warn" : "bad") as "ok" | "warn" | "bad";

export default function Billing() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["invoices"], queryFn: api.invoices.list });
  const customers = useQuery({ queryKey: ["customers"], queryFn: api.customers.list });
  const { user } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "purchases" ? "purchases" : "sales";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [cust, setCust] = useState("");
  const [sort, setSort] = useState("az");
  const all = data ?? [];
  const filtered = all.filter((i) => (!status || i.status === status) && (!cust || i.customerId === cust) && `${i.no} ${i.customer}`.toLowerCase().includes(q.toLowerCase()));
  const rows = sortBy(filtered, sort, (i) => i.customer, (i) => i.total, (i) => i.date);
  const live = all.filter((i) => i.status === "confirmed");
  const billed = live.reduce((s, i) => s + i.net, 0);
  const received = live.reduce((s, i) => s + i.paid, 0);
  const pending = live.reduce((s, i) => s + i.outstanding, 0);
  const build = (): ReportTable => ({ title: "Billing report", subtitle: `${rows.length} invoices`, columns: ["Invoice", "Date", "Customer", "Status", "Total", "Paid", "Outstanding"], rows: rows.map((i) => [i.no, inputDate(i.date), i.customer, i.status, i.total, i.paid, i.outstanding]), moneyCols: [4, 5, 6], summary: [["Total billed", inr(billed)], ["Received", inr(received)], ["Pending", inr(pending)]] });

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div><h1 className="text-3xl font-semibold tracking-tight">Billing</h1><p className="text-sm text-muted">{tab === "purchases" ? "Goods you bought. Stock goes up by itself." : `${all.length} invoices`}</p></div>
        {tab === "sales" && can(user?.role, "billing.create") && <button className={btnP} onClick={() => nav("/billing/new")}><Plus size={16} />Create bill</button>}
        {tab === "purchases" && can(user?.role, "purchases.create") && <button className={btnP} onClick={() => nav("/billing/purchase/new")}><Plus size={16} />Add purchase</button>}
      </header>
      <div className="glass inline-flex rounded-xl border p-1" role="tablist" aria-label="Billing">
        {([["sales", "Sales bills"], ["purchases", "Purchases"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams(k === "sales" ? {} : { tab: k }, { replace: true })} className={`h-10 rounded-lg px-5 text-sm font-medium ${tab === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{l}</button>)}
      </div>
      {tab === "purchases" ? <PurchaseList /> : <>
      <SummaryStrip reportsTo="/reports?tab=sales" items={[{ label: "Total billed", value: money(billed) }, { label: "Received", value: money(received), tone: "ok" }, { label: "Pending", value: money(pending), tone: "warn" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3"><ReportButton build={build} /><SortSelect value={sort} onChange={setSort} modes={["az", "za", "high", "low", "new"]} /></div>
      <div className="grid gap-3 md:grid-cols-[1fr_200px_220px]">
        <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" /><input className={`${inp} pl-9`} placeholder="Search by invoice number or customer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bills" /></div>
        <select className={inp} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option value="draft">Draft</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option></select>
        <select className={inp} value={cust} onChange={(e) => setCust(e.target.value)} aria-label="Customer"><option value="">All customers</option>{(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>

      {isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      {isError && <StateBox kind="error" text="Invoices could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text={all.length ? "No invoices match your filters." : "No invoices yet. Create your first bill."} />}
      {rows.length > 0 && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((i) => (
            <li key={i.id} className="border-t border-border first:border-t-0">
              <Link to={`/billing/${i.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-2">
                <div className="min-w-0"><p className="truncate text-sm font-medium">{i.customer}</p><p className="truncate text-xs text-muted">{i.no} · {shortDate(i.date)}</p></div>
                <div className="shrink-0 space-y-1 text-right">
                  <p className="text-sm font-semibold tabular-nums">{money(i.total)}</p>
                  <div className="flex justify-end gap-1.5">
                    <Badge tone={statusTone(i)}>{i.status[0].toUpperCase() + i.status.slice(1)}</Badge>
                    {i.status === "confirmed" && <Badge tone={payTone(i.payStatus)}>{i.payStatus}</Badge>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      </>}
    </div>
  );
}
