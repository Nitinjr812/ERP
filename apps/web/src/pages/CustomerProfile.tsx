import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Phone } from "lucide-react";
import { api } from "../api";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { btnG, StateBox } from "../components/ui/kit";
import { money, shortDate } from "../lib/format";
import { ReportButton } from "../components/ui/report";
import { partyEntries } from "../lib/partyReport";
import { CustomerForm } from "./Customers";

export default function CustomerProfile() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["customer", id], queryFn: () => api.customers.get(id) });
  const [edit, setEdit] = useState(false);

  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This customer could not be loaded." onRetry={refetch} />;
  const { customer: c, invoices, totals } = data;
  const history = invoices.flatMap((i) => [
    { id: i.id, date: i.date, text: `Invoice ${i.no}`, amount: i.total, kind: "bill" as const },
    ...i.payments.map((p) => ({ id: p.id, date: p.date, text: `Payment received for ${i.no}`, amount: p.amount, kind: "pay" as const })),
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
        <div className="flex gap-2">
          <ReportButton label="Report" build={() => ({ ...partyEntries({ ledger: [], payments: [], invoices }, "customers", [c]), title: `${c.name} report` })} />
          <button className={btnG} onClick={() => setEdit(true)}><Pencil size={15} />Edit</button>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {[["Total sales", totals.totalSales], ["Total paid", totals.paid], ["Outstanding", totals.outstanding]].map(([l, v], i) => (
          <div key={l as string} className="glass rounded-2xl border p-4">
            <p className="text-xs text-muted">{l}</p>
            <p className="mt-1.5 truncate text-lg font-semibold tabular-nums md:text-xl" style={i === 2 && totals.outstanding > 0 ? { color: "var(--warn)" } : undefined}>{money(v as number)}</p>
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
              <Row key={i.id} title={i.no} sub={shortDate(i.date)}
                right={<><p className="font-medium tabular-nums">{money(i.total)}</p><Badge tone={i.payStatus === "Paid" ? "ok" : i.payStatus === "Partially Paid" ? "warn" : "bad"}>{i.payStatus}</Badge></>} />
            ))}</ul>
          )}
        </Panel>
        <Panel title="Transaction history">
          {history.length === 0 ? <p className="py-6 text-center text-sm text-muted">No transactions yet.</p> : (
            <ul>{history.map((h) => (
              <Row key={h.id} title={h.text} sub={shortDate(h.date)} right={<span className="font-medium tabular-nums" style={{ color: h.kind === "pay" ? "var(--ok)" : undefined }}>{h.kind === "pay" ? "-" : "+"}{money(h.amount)}</span>} />
            ))}</ul>
          )}
        </Panel>
      </div>
      {edit && <CustomerForm initial={{ ...c, totalSales: totals.totalSales, outstanding: totals.outstanding }} onClose={() => setEdit(false)} />}
    </div>
  );
}
