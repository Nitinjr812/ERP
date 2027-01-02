import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Download, Pencil, Printer, Trash2, Undo2, Wallet, XCircle } from "lucide-react";
import { api } from "../api";
import type { InvoiceRow, PayMethod } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { dateTime, money, num, shortDate, todayInput } from "../lib/format";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { bad, btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { BILL_KEYS } from "../lib/billKeys";
import { useAction, useToast } from "../components/ui/toast";
import { payTone, statusTone } from "./Billing";

const KEYS = [["invoice"], ["invoices"], ["stock"], ["movements"], ["stock-statement"], ["cashbook"], ["customers"], ["customer"]];
const METHODS: PayMethod[] = ["Cash", "UPI", "Bank", "Cheque"];

function PaymentForm({ inv, onClose }: { inv: InvoiceRow; onClose: () => void }) {
  const [amount, setAmount] = useState(String(inv.outstanding));
  const [date, setDate] = useState(todayInput());
  const [method, setMethod] = useState<PayMethod>("UPI");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const pay = useAction(() => api.invoices.addPayment(inv.id, { amount: Number(amount), date, method, note: note || undefined }), { keys: KEYS, ok: "Payment recorded", done: onClose });
  return (
    <Modal title="Add payment" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(amount) > 0)) return setErr("Enter an amount greater than zero."); setErr(""); pay.mutate(undefined); }}>
        <p className="text-sm text-muted">Outstanding: <b className="text-fg">{money(inv.outstanding)}</b></p>
        <Field label="Amount (₹)" error={err}><input className={inp} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Method"><select className={inp} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        </div>
        <Field label="Note"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={pay.isPending}>Save payment</button></div>
      </form>
    </Modal>
  );
}

function ReturnForm({ inv, onClose }: { inv: InvoiceRow; onClose: () => void }) {
  const sold = new Map<string, { name: string; unit: string; sold: number; back: number }>();
  inv.items.forEach((l) => { const x = sold.get(l.itemId) ?? { name: l.name, unit: l.unit, sold: 0, back: 0 }; x.sold += l.qty; sold.set(l.itemId, x); });
  inv.returns.forEach((r) => r.lines.forEach((l) => { const x = sold.get(l.itemId); if (x) x.back += l.qty; }));
  const [qty, setQty] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const ret = useAction(() => api.invoices.returnItems(inv.id, { lines: [...sold.keys()].map((itemId) => ({ itemId, qty: Number(qty[itemId]) || 0 })), note: note || undefined }), { keys: KEYS, ok: "Return recorded and stock restored", done: onClose });
  return (
    <Modal title="Sales return" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); ret.mutate(undefined); }}>
        {[...sold].map(([itemId, x]) => (
          <Field key={itemId} label={`${x.name}: sold ${num(x.sold)}, returned ${num(x.back)} (${x.unit})`}>
            <input className={inp} inputMode="decimal" placeholder="Quantity to return" value={qty[itemId] ?? ""} onChange={(e) => setQty({ ...qty, [itemId]: e.target.value })} disabled={x.sold - x.back <= 0} />
          </Field>
        ))}
        <Field label="Reason"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <p className="text-xs text-muted">Returned quantity goes back into stock and the value is credited against this invoice.</p>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={ret.isPending}>Record return</button></div>
      </form>
    </Modal>
  );
}

export default function InvoiceDetail() {
  const { id = "" } = useParams();
  const { data: inv, isLoading, isError, refetch } = useQuery({ queryKey: ["invoice", id], queryFn: () => api.invoices.get(id) });
  const stockQ = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const stockPhotos = new Map((stockQ.data ?? []).map((i) => [i.id, i.photo]));
  const stock = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  const { user } = useAuth();
  const { toast } = useToast();
  const role = user?.role;
  const [dlg, setDlg] = useState<"confirm" | "cancel" | "pay" | "return" | null>(null);
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const close = () => { setDlg(null); setOverride(false); setReason(""); };

  const confirm = useAction((r?: string) => api.invoices.confirm(id, r ? { reason: r } : undefined), { keys: KEYS, ok: "Invoice confirmed and stock updated", done: close });
  const cancel = useAction(() => api.invoices.cancel(id), { keys: KEYS, ok: "Invoice cancelled and stock restored", done: close });

  const nav = useNavigate();
  const [doomed, setDoomed] = useState(false);
  const del = useAction(() => api.invoices.remove(id), { keys: BILL_KEYS.filter((k) => k[0] !== "invoice"), ok: "Bill deleted", done: () => nav("/billing") });
  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !inv) return <StateBox kind="error" text="This invoice could not be loaded." onRetry={refetch} />;

  const need = new Map<string, number>();
  inv.items.forEach((l) => need.set(l.itemId, (need.get(l.itemId) ?? 0) + l.qty));
  const short = [...need].flatMap(([iid, q]) => { const s = stock.data?.find((x) => x.id === iid); return s && s.qty < q ? [`${s.name}: need ${num(q)}, have ${num(s.qty)}`] : []; });
  const co = settings.data?.company;
  const mayOverride = can(role, "billing.override");

  return (
    <div className="space-y-5">
      <Link to="/billing" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg print:hidden"><ArrowLeft size={16} />Billing</Link>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2"><Badge tone={statusTone(inv)}>{inv.status[0].toUpperCase() + inv.status.slice(1)}</Badge>{inv.status === "confirmed" && <Badge tone={payTone(inv.payStatus)}>{inv.payStatus}</Badge>}</div>
        <div className="flex flex-wrap gap-2">
          {inv.status !== "cancelled" && !inv.returns.length && can(role, inv.status === "draft" ? "billing.create" : "billing.confirm") && <Link to={`/billing/${inv.id}/edit`} className={btnG}><Pencil size={15} />Edit</Link>}
          {inv.status === "draft" && can(role, "billing.confirm") && <button className={btnP} onClick={() => setDlg("confirm")}><CheckCircle2 size={15} />Confirm invoice</button>}
          {inv.status === "confirmed" && inv.outstanding > 0 && can(role, "billing.payment") && <button className={btnP} onClick={() => setDlg("pay")}><Wallet size={15} />Add payment</button>}
          {inv.status === "confirmed" && can(role, "billing.return") && <button className={btnG} onClick={() => setDlg("return")}><Undo2 size={15} />Return</button>}
          {inv.status === "confirmed" && can(role, "billing.cancel") && <button className={btnG} onClick={() => setDlg("cancel")}><XCircle size={15} />Cancel</button>}
          {can(role, "billing.cancel") && <button className={btnG} style={bad} onClick={() => setDoomed(true)}><Trash2 size={15} />Delete</button>}
          <button className={btnG} onClick={() => window.print()}><Printer size={15} />Print</button>
          <button className={btnG} onClick={() => { toast("In the print window, choose Save as PDF."); setTimeout(() => window.print(), 300); }}><Download size={15} />PDF</button>
        </div>
      </div>

      <article className="glass rounded-2xl border p-6 md:p-8" aria-label={`Invoice ${inv.no}`}>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div><p className="text-xl font-semibold">{co?.name ?? "Design Book"}</p><p className="text-sm text-muted">{co?.address}{co?.phone ? ` · ${co.phone}` : ""}</p></div>
          <div className="text-right"><p className="text-2xl font-semibold tracking-tight">{inv.no}</p><p className="text-sm text-muted">{shortDate(inv.date)}{inv.status !== "confirmed" ? ` · ${inv.status.toUpperCase()}` : ""}</p></div>
        </header>
        <div className="py-5"><p className="text-xs text-muted">Billed to</p><p className="font-medium">{inv.customer}</p></div>
        <ul>
          {inv.items.map((l) => {
            const photo = l.photo ?? stockPhotos.get(l.itemId); // bills made before photos were saved on them use the item's current photo
            return (
              <li key={l.id} className="flex items-center gap-3 border-t border-border py-3 first:border-t-0">
                {photo ? <img loading="lazy" decoding="async" src={photo} alt={l.name} className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-surface-2 text-[10px] text-muted print:hidden">No photo</span>}
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{l.name}</p><p className="truncate text-xs text-muted">{`${num(l.qty)} ${l.unit} × ${money(l.rate)}${l.discount ? ` · ${l.discount}% off` : ""}${l.taxName ? ` · ${l.taxName}${l.taxInclusive ? " incl." : ""}` : ""}`}</p></div>
                <span className="shrink-0 font-medium tabular-nums">{money(l.total)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="ml-auto mt-5 max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{money(inv.subtotal)}</dd></div>
          {inv.discountTotal > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="tabular-nums">-{money(inv.discountTotal)}</dd></div>}
          {inv.taxTotal > 0 && <div className="flex justify-between"><dt className="text-muted">Tax</dt><dd className="tabular-nums">{money(inv.taxTotal)}</dd></div>}
          <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(inv.total)}</dd></div>
          {inv.returned > 0 && <div className="flex justify-between"><dt className="text-muted">Returns credit</dt><dd className="tabular-nums">-{money(inv.returned)}</dd></div>}
          {inv.status === "confirmed" && <>
            <div className="flex justify-between"><dt className="text-muted">Paid</dt><dd className="tabular-nums">{money(inv.paid)}</dd></div>
            <div className="flex justify-between font-semibold"><dt>Balance due</dt><dd className="tabular-nums">{money(inv.outstanding)}</dd></div>
          </>}
        </dl>
        {inv.notes && <p className="mt-5 text-sm text-muted">Notes: {inv.notes}</p>}
      </article>

      <div className="grid gap-4 lg:grid-cols-2 print:hidden">
        <Panel title="Payments">
          {inv.payments.length === 0 ? <p className="py-6 text-center text-sm text-muted">No payments recorded.</p> : <ul>{inv.payments.map((p) => <Row key={p.id} title={money(p.amount)} sub={`${shortDate(p.date)} · ${p.method}${p.note ? ` · ${p.note}` : ""}`} />)}</ul>}
        </Panel>
        <Panel title="Returns">
          {inv.returns.length === 0 ? <p className="py-6 text-center text-sm text-muted">No returns.</p> : <ul>{inv.returns.map((r) => <Row key={r.id} title={r.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")} sub={`${dateTime(r.date)} · ${r.by}${r.note ? ` · ${r.note}` : ""}`} right={<span className="tabular-nums">-{money(r.value)}</span>} />)}</ul>}
        </Panel>
        {inv.override && <p className="glass rounded-xl border px-4 py-3 text-sm lg:col-span-2" style={bad}>Confirmed with a negative-stock override by {inv.override.by}: {inv.override.reason}</p>}
      </div>

      {dlg === "confirm" && (
        <Modal title="Confirm invoice" onClose={close}>
          <p className="text-sm text-muted">Confirming deducts the sold quantities from stock. This happens once and can be undone only by cancelling the invoice.</p>
          {short.length > 0 && (
            <div className="mt-4 space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="font-medium" style={bad}>Not enough stock</p>
              <ul className="list-disc pl-5 text-muted">{short.map((s) => <li key={s}>{s}</li>)}</ul>
              {mayOverride ? (
                <>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />Authorize negative stock</label>
                  {override && <input className={inp} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />}
                </>
              ) : <p className="text-muted">Ask a Manager or Super Admin to authorize an override, or add stock first.</p>}
            </div>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button className={btnG} onClick={close}>Cancel</button>
            <button className={btnP} disabled={confirm.isPending || (short.length > 0 && (!mayOverride || !override || reason.trim().length < 3))} onClick={() => confirm.mutate(short.length ? reason : undefined)}>{confirm.isPending ? "Confirming…" : "Confirm invoice"}</button>
          </div>
        </Modal>
      )}
      {dlg === "cancel" && <Confirm title="Cancel invoice" danger label="Cancel invoice" busy={cancel.isPending} onClose={close} onConfirm={() => cancel.mutate(undefined)} body={`Cancel ${inv.no}? The sold quantities go back into stock. Invoices with payments or returns can't be cancelled.`} />}
      {doomed && <Confirm title="Delete bill" danger label="Delete" busy={del.isPending} onClose={() => setDoomed(false)} onConfirm={() => del.mutate(undefined)} body={`Delete ${inv.no} for good? Stock is put back and its payments are removed from the cash book.`} />}
      {dlg === "pay" && <PaymentForm inv={inv} onClose={close} />}
      {dlg === "return" && <ReturnForm inv={inv} onClose={close} />}
    </div>
  );
}
