import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Printer, Trash2, Undo2, Wallet } from "lucide-react";
import { api } from "../api";
import type { PayMethod, Purchase } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Badge, Panel, Skeleton } from "../components/ui";
import { btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { BILL_KEYS } from "../lib/billKeys";
import { useAction } from "../components/ui/toast";
import { dateTime, inputDate, money, num, shortDate, todayInput } from "../lib/format";
import { can } from "../lib/permissions";

const KEYS = [["purchase"], ["purchases"], ["stock"], ["suppliers"], ["supplier"], ["cashbook"], ["movements"], ["stock-statement"]];
const METHODS: PayMethod[] = ["Cash", "UPI", "Bank", "Cheque"];

function PayForm({ id, due, onClose }: { id: string; due: number; onClose: () => void }) {
  const [amount, setAmount] = useState(String(due));
  const [date, setDate] = useState(todayInput());
  const [method, setMethod] = useState<PayMethod>("Cash");
  const pay = useAction(() => api.purchases.addPayment(id, { amount: Number(amount), date: new Date(`${date}T${new Date().toTimeString().slice(0, 8)}`).toISOString(), method }), { keys: KEYS, ok: "Payment recorded", done: onClose });
  return (
    <Modal title="Pay the supplier" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); pay.mutate(undefined); }}>
        <p className="text-sm text-muted">Still to give: <b className="text-fg">{money(due)}</b></p>
        <Field label="Amount (₹)"><input className={inp} inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input className={inp} type="date" max={todayInput()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Paid by"><select className={inp} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={pay.isPending}>Save payment</button></div>
      </form>
    </Modal>
  );
}

function EditForm({ p, onClose }: { p: Purchase; onClose: () => void }) {
  const [date, setDate] = useState(inputDate(p.date));
  const [notes, setNotes] = useState(p.notes ?? "");
  const [lines, setLines] = useState(p.items.map((l) => ({ id: l.id, name: l.name, unit: l.unit, qty: String(l.qty), rate: String(l.rate) })));
  const save = useAction(() => api.purchases.update(p.id, { date, notes: notes || undefined, items: lines.map((l) => ({ id: l.id, qty: Number(l.qty), rate: Number(l.rate) })) }), { keys: BILL_KEYS, ok: "Purchase saved", done: onClose });
  const set = (id: string, v: { qty?: string; rate?: string }) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...v } : l)));
  return (
    <Modal title={`Edit ${p.no}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <Field label="Date"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {lines.map((l) => (
          <div key={l.id} className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between"><p className="text-sm font-medium">{l.name}</p>{lines.length > 1 && <button type="button" aria-label={`Remove ${l.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}><Trash2 size={16} /></button>}</div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Quantity (${l.unit})`}><input className={inp} inputMode="decimal" value={l.qty} onChange={(e) => set(l.id, { qty: e.target.value })} /></Field>
              <Field label="Rate (₹)"><input className={inp} inputMode="decimal" value={l.rate} onChange={(e) => set(l.id, { rate: e.target.value })} /></Field>
            </div>
          </div>
        ))}
        <Field label="Note"><input className={inp} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}

export default function PurchaseDetail() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const { data: p, isLoading, isError, refetch } = useQuery({ queryKey: ["purchase", id], queryFn: () => api.purchases.get(id) });
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const cancel = useAction(() => api.purchases.cancel(id), { keys: KEYS, ok: "Purchase cancelled, stock taken back", done: () => setCancelling(false) });
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [doomed, setDoomed] = useState(false);
  const del = useAction(() => api.purchases.remove(id), { keys: BILL_KEYS.filter((k) => k[0] !== "purchase"), ok: "Purchase deleted", done: () => nav("/billing?tab=purchases") });
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !p) return <StateBox kind="error" text="This purchase could not be loaded." onRetry={refetch} />;
  const live = p.status === "confirmed";
  return (
    <div className="space-y-5">
      <Link to="/billing?tab=purchases" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg print:hidden"><ArrowLeft size={16} />Billing</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{p.no}</h1>
          <p className="text-sm text-muted">{shortDate(p.date)} · by {p.createdBy}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{live ? (p.outstanding > 0 ? <Badge tone="warn">Due {money(p.outstanding)}</Badge> : <Badge tone="ok">Paid</Badge>) : <Badge tone="bad">Cancelled</Badge>}</div>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button className={btnG} onClick={() => window.print()}><Printer size={16} />Print / PDF</button>
          {live && can(user?.role, "purchases.create") && <button className={btnG} onClick={() => setEditing(true)}><Pencil size={16} />Edit</button>}
          {can(user?.role, "billing.cancel") && <button className={btnG} onClick={() => setDoomed(true)}><Trash2 size={16} />Delete</button>}
          {live && p.outstanding > 0 && can(user?.role, "suppliers.pay") && <button className={btnP} onClick={() => setPaying(true)}><Wallet size={16} />Pay supplier</button>}
          {live && !p.payments.length && can(user?.role, "billing.cancel") && <button className={btnG} onClick={() => setCancelling(true)}><Undo2 size={16} />Cancel purchase</button>}
        </div>
      </header>

      <Panel title="Supplier">
        {p.supplier ? <Link to={`/suppliers/${p.supplier.id}`} className="text-sm font-medium hover:underline">{p.supplier.name}</Link> : "—"}
        {p.supplier?.phone && <p className="text-xs text-muted">{p.supplier.phone}</p>}
        {p.notes && <p className="mt-2 text-sm text-muted">{p.notes}</p>}
      </Panel>

      <Panel title="Items">
        <ul>
          {p.items.map((l) => (
            <li key={l.id} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
              {l.photo ? <img loading="lazy" decoding="async" src={l.photo} alt={l.name} className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-surface-2 text-xs text-muted">No photo</span>}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{l.name}</p><p className="truncate text-xs text-muted">{l.code} · {num(l.qty)} {l.unit} × {money(l.rate)}</p></div>
              <b className="shrink-0 text-sm tabular-nums">{money(l.total)}</b>
            </li>
          ))}
        </ul>
        <div className="mt-2 space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between"><span className="text-muted">Total</span><b className="tabular-nums">{money(p.total)}</b></div>
          <div className="flex justify-between"><span className="text-muted">Paid</span><span className="tabular-nums" style={{ color: "var(--ok)" }}>{money(p.paid)}</span></div>
          {live && <div className="flex justify-between"><span className="text-muted">You will give</span><b className="tabular-nums" style={{ color: p.outstanding ? "var(--bad)" : undefined }}>{money(p.outstanding)}</b></div>}
        </div>
      </Panel>

      {p.payments.length > 0 && (
        <Panel title="Payments">
          <ul>{p.payments.map((x) => <li key={x.id} className="flex items-center justify-between border-t border-border py-2.5 text-sm first:border-t-0"><span>{dateTime(x.date)} · {x.method}</span><b className="tabular-nums">{money(x.amount)}</b></li>)}</ul>
        </Panel>
      )}
      {editing && <EditForm p={p} onClose={() => setEditing(false)} />}
      {doomed && <Confirm title="Delete this purchase?" danger label="Delete" busy={del.isPending} onClose={() => setDoomed(false)} onConfirm={() => del.mutate(undefined)} body="Its goods leave stock, and its amount and payments are removed. This cannot be undone." />}
      {paying && <PayForm id={p.id} due={p.outstanding} onClose={() => setPaying(false)} />}
      {cancelling && <Confirm title="Cancel this purchase?" danger body="The goods are taken out of stock again and the amount owed to the supplier is removed. This only works while nothing has been paid and the stock is still there." label="Cancel purchase" busy={cancel.isPending} onConfirm={() => cancel.mutate(undefined)} onClose={() => setCancelling(false)} />}
    </div>
  );
}
