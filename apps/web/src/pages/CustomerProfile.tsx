import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Phone, Trash2 } from "lucide-react";
import { api } from "../api";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { btnG, Confirm, StateBox } from "../components/ui/kit";
import { money, shortDate } from "../lib/format";
import { useAuth } from "../auth/AuthProvider";
import { useAction } from "../components/ui/toast";
import { BILL_KEYS } from "../lib/billKeys";
import { can } from "../lib/permissions";
import { CustomerForm } from "./Customers";

export default function CustomerProfile() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["customer", id], queryFn: () => api.customers.get(id) });
  const [edit, setEdit] = useState(false);

  const { user } = useAuth();
  const [doomed, setDoomed] = useState<{ id: string; no: string } | null>(null);
  const del = useAction((billId: string) => api.invoices.remove(billId), { keys: BILL_KEYS, ok: "Bill deleted", done: () => setDoomed(null) });
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This customer could not be loaded." onRetry={refetch} />;
  const { customer: c, invoices, totals } = data;
  const history = invoices.flatMap((i) => [
    { id: i.id, bill: i.id, date: i.date, text: `Invoice ${i.no}`, amount: i.total, kind: "bill" as const },
    ...i.payments.map((p) => ({ id: p.id, bill: i.id, date: p.date, text: `Payment received for ${i.no}`, amount: p.amount, kind: "pay" as const })),
  ]);

  return (
    <div className="space-y-5">
      <Link to="/parties" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />Parties</Link>
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{c.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <span className="inline-flex items-center gap-1"><Phone size={14} />{c.phone}</span>
            {c.altPhone && <span>{c.altPhone}</span>}{c.city && <span>{c.city}</span>}
          </p>
        </div>
        <button className={btnG} onClick={() => setEdit(true)}><Pencil size={15} />Edit</button>
      </header>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[["Total sales", totals.totalSales], ["Total paid", totals.paid], ["Outstanding", totals.outstanding]].map(([l, v], i) => (
          <div key={l as string} className="glass min-w-0 rounded-2xl border p-2.5 sm:p-4">
            <p className="text-xs text-muted">{l}</p>
            <p className="mt-1.5 text-[13px] font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-lg md:text-xl" style={i === 2 && totals.outstanding > 0 ? { color: "var(--warn)" } : undefined}>{money(v as number)}</p>
          </div>
        ))}
      </div>

      {(c.business || c.address || c.notes) && (
        <Panel title="Details">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            {[["Business", c.business], ["Address", c.address], ["Notes", c.notes]].map(([k, v]) => v && <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Previous bills">
          {invoices.length === 0 ? <p className="py-6 text-center text-sm text-muted">No bills for this customer yet.</p> : (
            <ul>{invoices.map((i) => (
              <li key={i.id} className="flex items-center gap-2 border-t border-border py-2 first:border-t-0">
                <Link to={`/billing/${i.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 py-1">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{i.no}</span><span className="block text-xs text-muted">{shortDate(i.date)}</span></span>
                  <span className="text-right"><span className="block text-sm font-medium tabular-nums">{money(i.total)}</span><Badge tone={i.payStatus === "Paid" ? "ok" : i.payStatus === "Partially Paid" ? "warn" : "bad"}>{i.payStatus}</Badge></span>
                </Link>
                {i.status !== "cancelled" && !i.returns.length && can(user?.role, i.status === "draft" ? "billing.create" : "billing.confirm") && <Link to={`/billing/${i.id}/edit`} aria-label={`Edit ${i.no}`} className="p-2 text-muted"><Pencil size={15} /></Link>}
                {can(user?.role, "billing.cancel") && <button aria-label={`Delete ${i.no}`} className="p-2 text-muted" onClick={() => setDoomed({ id: i.id, no: i.no })}><Trash2 size={15} /></button>}
              </li>
            ))}</ul>
          )}
        </Panel>
        <Panel title="Transaction history">
          {history.length === 0 ? <p className="py-6 text-center text-sm text-muted">No transactions yet.</p> : (
            <ul>{history.map((h) => (
              <Row key={h.id} title={<Link to={`/billing/${h.bill}`}>{h.text}</Link>} sub={shortDate(h.date)} right={<span className="font-medium tabular-nums" style={{ color: h.kind === "pay" ? "var(--ok)" : undefined }}>{h.kind === "pay" ? "-" : "+"}{money(h.amount)}</span>} />
            ))}</ul>
          )}
        </Panel>
      </div>
      {doomed && <Confirm title="Delete bill" danger label="Delete" busy={del.isPending} onClose={() => setDoomed(null)} onConfirm={() => del.mutate(doomed.id)} body={`Delete ${doomed.no} for good? Stock is put back and its payments are removed from the cash book.`} />}
      {edit && <CustomerForm initial={{ ...c, totalSales: totals.totalSales, outstanding: totals.outstanding }} onClose={() => setEdit(false)} />}
    </div>
  );
}
