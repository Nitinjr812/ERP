import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Wallet } from "lucide-react";
import { api } from "../api";
import type { LedgerRow, SupplierRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { money, num, shortDate, todayInput } from "../lib/format";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { Avatar, btnG, btnP, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { SupplierForm } from "./Suppliers";

function PaymentForm({ supplierId, ledger, onClose }: { supplierId: string; ledger: LedgerRow[]; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayInput());
  const [note, setNote] = useState("");
  const [ledgerId, setLedgerId] = useState("");
  const [err, setErr] = useState("");
  const pay = useAction(() => api.suppliers.addPayment(supplierId, { amount: Number(amount), date, note: note || undefined, ledgerId: ledgerId || undefined }), { keys: [["cashbook"], ["supplier"], ["suppliers"], ["dashboard"]], ok: "Payment recorded", done: onClose });
  const open = ledger.filter((l) => l.status === "active" && l.outstanding > 0);
  return (
    <Modal title="Record payment" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(amount) > 0)) return setErr("Enter an amount greater than zero."); setErr(""); pay.mutate(undefined); }}>
        <Field label="Amount paid (₹)" error={err}><input className={inp} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Payment date"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Apply to work entry (optional)">
          <select className={inp} value={ledgerId} onChange={(e) => setLedgerId(e.target.value)}>
            <option value="">On account (not linked)</option>
            {open.map((l) => <option key={l.id} value={l.id}>{l.designNo} · {l.stage} · {money(l.outstanding)} due</option>)}
          </select>
        </Field>
        <Field label="Note"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={pay.isPending}>Save payment</button></div>
      </form>
    </Modal>
  );
}

export default function SupplierProfile() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["supplier", id], queryFn: () => api.suppliers.get(id) });
  const { user } = useAuth();
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This supplier could not be loaded." onRetry={refetch} />;
  const { supplier: s, ledger, payments, totals } = data;

  return (
    <div className="space-y-5">
      <Link to="/parties?tab=suppliers" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />Parties</Link>
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={s.name} src={s.photo} size={56} />
          <div><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{s.name}</h1><p className="text-sm text-muted">{s.category} · {s.phone}{s.address ? ` · ${s.address}` : ""}</p></div>
        </div>
        <div className="flex gap-2">
          {can(user?.role, "suppliers.pay") && <button className={btnP} onClick={() => setPay(true)}><Wallet size={15} />Record payment</button>}
          <button className={btnG} onClick={() => setEdit(true)} aria-label="Edit supplier"><Pencil size={15} /></button>
        </div>
      </header>
      {s.notes && <p className="glass rounded-xl border px-4 py-3 text-sm">{s.notes}</p>}

      <div className="grid grid-cols-3 gap-3">
        {[["Total work", totals.work], ["Paid", totals.paid], ["Outstanding", totals.outstanding]].map(([l, v], i) => (
          <div key={l as string} className="glass rounded-2xl border p-4"><p className="text-xs text-muted">{l}</p>
            <p className="mt-1.5 truncate text-lg font-semibold tabular-nums md:text-xl" style={i === 2 && totals.outstanding > 0 ? { color: "var(--warn)" } : undefined}>{money(v as number)}</p></div>
        ))}
      </div>

      <Panel title="Work ledger">
        {ledger.length === 0 ? <p className="py-6 text-center text-sm text-muted">No work entries yet. They appear here when this supplier is chosen on a production stage.</p> : (
          <ul>{ledger.map((l) => (
            <Row key={l.id}
              title={<span className={l.status === "cancelled" ? "line-through opacity-60" : ""}>{l.kind === "purchase" && l.purchaseId ? <Link to={`/billing/purchase/${l.purchaseId}`} className="hover:underline">{l.designNo} · Purchase</Link> : <>{l.designNo} · {l.stage}</>}</span>}
              sub={l.kind === "purchase" ? `${shortDate(l.date)} · Purchase of ${num(l.qty)} units · ${money(l.amount)}` : `${shortDate(l.date)} · ${num(l.qty)} × ₹${l.rate} = ${money(l.amount)}`}
              right={l.status === "cancelled" ? <Badge tone="bad">Reversed</Badge> : <><p className="font-medium tabular-nums">{money(l.amount)}</p><p className="text-xs text-muted">Paid {money(l.paid)} · Due {money(l.outstanding)}</p></>} />
          ))}</ul>
        )}
      </Panel>
      <Panel title="Payments">
        {payments.length === 0 ? <p className="py-6 text-center text-sm text-muted">No payments recorded yet.</p> : (
          <ul>{payments.map((p) => <Row key={p.id} title={money(p.amount)} sub={`${shortDate(p.date)}${p.note ? ` · ${p.note}` : ""}`} right={<Badge tone={p.ledgerId ? "ok" : "muted"}>{p.ledgerId ? "Linked to work" : "On account"}</Badge>} />)}</ul>
        )}
      </Panel>
      {edit && <SupplierForm initial={{ ...s, ...totals } as SupplierRow} onClose={() => setEdit(false)} />}
      {pay && <PaymentForm supplierId={s.id} ledger={ledger} onClose={() => setPay(false)} />}
    </div>
  );
}
