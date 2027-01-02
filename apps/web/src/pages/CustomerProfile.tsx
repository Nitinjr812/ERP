import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { api } from "../api";
import { Badge, Panel, Skeleton } from "../components/ui";
import { btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { money, shortDate, todayInput } from "../lib/format";
import { useAuth } from "../auth/AuthProvider";
import { useAction } from "../components/ui/toast";
import { BILL_KEYS } from "../lib/billKeys";
import { can } from "../lib/permissions";
import { CustomerForm } from "./Customers";
import PartyLedger from "../components/PartyLedger";
import { customerLines } from "../lib/khata";
import type { InvoiceRow, PayMethod } from "../api/types";

export default function CustomerProfile() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["customer", id], queryFn: () => api.customers.get(id) });
  const [edit, setEdit] = useState(false);
  const [receive, setReceive] = useState(false);
  const nav = useNavigate();

  const { user } = useAuth();
  const [doomed, setDoomed] = useState<{ id: string; no: string } | null>(null);
  const del = useAction((billId: string) => api.invoices.remove(billId), { keys: BILL_KEYS, ok: "Bill deleted", done: () => setDoomed(null) });
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This customer could not be loaded." onRetry={refetch} />;
  const { customer: c, invoices, totals } = data;
  const pay = can(user?.role, "billing.payment");
  const due = invoices.filter((i) => i.status === "confirmed" && i.outstanding > 0).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <PartyLedger name={c.name} kind="Customer" phone={c.phone} back="/parties" lines={customerLines(invoices)} onSettings={() => setEdit(true)}
      onGave={can(user?.role, "billing.create") ? () => nav(`/billing/new?customer=${c.id}`) : undefined}
      onGot={pay && due.length ? () => setReceive(true) : undefined}>
      <details className="glass mt-3 rounded-xl border px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Bills and details ({invoices.length})</summary>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          {[["Alternate phone", c.altPhone], ["City", c.city], ["Business", c.business], ["Address", c.address], ["Notes", c.notes]].map(([k, v]) => v && <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="mt-3">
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
        </div>
      </details>
      {receive && <Receive bills={due} onClose={() => setReceive(false)} />}
      {doomed && <Confirm title="Delete bill" danger label="Delete" busy={del.isPending} onClose={() => setDoomed(null)} onConfirm={() => del.mutate(doomed.id)} body={`Delete ${doomed.no} for good? Stock is put back and its payments are removed from the cash book.`} />}
      {edit && <CustomerForm initial={{ ...c, totalSales: totals.totalSales, outstanding: totals.outstanding }} onClose={() => setEdit(false)} />}
    </PartyLedger>
  );
}

/** "You got": money received against one of the customer's unpaid bills (oldest chosen first). */
function Receive({ bills, onClose }: { bills: InvoiceRow[]; onClose: () => void }) {
  const [billId, setBill] = useState(bills[0].id);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayInput());
  const [method, setMethod] = useState<PayMethod>("Cash");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const bill = bills.find((b) => b.id === billId) ?? bills[0];
  const save = useAction(() => api.invoices.addPayment(bill.id, { amount: Number(amount), date, method, note: note || undefined }), { keys: BILL_KEYS, ok: "Payment saved", done: onClose });
  return (
    <Modal title="You got" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(amount) > 0) || Number(amount) > bill.outstanding + 0.005) return setErr(`Enter an amount up to ${money(bill.outstanding)}, the amount due on this bill.`); setErr(""); save.mutate(undefined); }}>
        <Field label="Against bill"><select className={inp} value={billId} onChange={(e) => setBill(e.target.value)}>{bills.map((b) => <option key={b.id} value={b.id}>{b.no} · due {money(b.outstanding)}</option>)}</select></Field>
        <Field label="Amount (₹)" error={err}><input autoFocus className={inp} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Date"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Mode"><select className={inp} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{["Cash", "UPI", "Bank", "Cheque"].map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Note"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}
