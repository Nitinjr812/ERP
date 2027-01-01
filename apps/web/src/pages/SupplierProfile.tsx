import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { api, type EntryInput } from "../api";
import type { LedgerRow, PayMethod, SupplierPayment, Supplier, SupplierRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { inputDate, money, num, shortDate, todayInput } from "../lib/format";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { Avatar, btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction, useToast } from "../components/ui/toast";
import { ReportButton } from "../components/ui/report";
import { partyEntries } from "../lib/partyReport";
import { SupplierForm } from "./Suppliers";

type Data = { supplier: Supplier; ledger: LedgerRow[]; payments: SupplierPayment[]; totals: { work: number; paid: number; outstanding: number } };
type Editing = { kind: "gave" | "got"; id?: string; amount?: number; date?: string; note?: string; method?: PayMethod };

function EntryForm({ supplierId, entry, onClose }: { supplierId: string; entry: Editing; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [amount, setAmount] = useState(entry.amount ? String(entry.amount) : "");
  const [date, setDate] = useState(entry.date ? inputDate(entry.date) : todayInput());
  const [note, setNote] = useState(entry.note ?? "");
  const [method, setMethod] = useState<PayMethod>(entry.method ?? "Cash");
  const [cash, setCash] = useState(false);
  const [err, setErr] = useState("");
  const gave = entry.kind === "gave";
  const key = ["supplier", supplierId];
  // The form closes at once and the entry shows straight away; saving carries on behind it.
  const save = useMutation({
    mutationFn: async (v: EntryInput) => {
      if (!navigator.onLine) throw new Error("You are offline.");
      if (entry.id) return gave ? api.entries.editPayment(entry.id, v) : api.entries.editGot(entry.id, v);
      return gave ? api.suppliers.addPayment(supplierId, v) : api.entries.addGot(supplierId, v);
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<Data>(key, (d) => {
        if (!d || entry.id) return d;
        const id = "saving";
        const totals = gave ? { ...d.totals, paid: d.totals.paid + v.amount, outstanding: d.totals.outstanding - v.amount } : { ...d.totals, work: d.totals.work + v.amount, outstanding: d.totals.outstanding + v.amount };
        return gave ? { ...d, totals, payments: [{ id, supplierId, amount: v.amount, date: v.date, note: "Saving…" }, ...d.payments] }
          : { ...d, totals, ledger: [{ id, supplierId, kind: "manual", designNo: "Entry", stage: "Saving…", date: v.date, amount: v.amount, status: "active", paid: 0, outstanding: v.amount } as unknown as LedgerRow, ...d.ledger] };
      });
    },
    onSuccess: () => toast("Saved"),
    onError: (e, v) => toast(`NOT saved (${money(v.amount)}): ${e instanceof Error ? e.message : "try again"}`, "bad"),
    onSettled: () => [key, ["suppliers"], ["cashbook"], ["dashboard"], ["reports"]].forEach((k) => qc.invalidateQueries({ queryKey: k })),
  });
  return (
    <Modal title={`${entry.id ? "Edit: " : ""}${gave ? "You gave" : "You got"}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(amount) > 0)) return setErr("Enter an amount greater than zero."); save.mutate({ amount: Number(amount), date, note: note || undefined, method, cash: !gave && cash }); onClose(); }}>
        <Field label="Amount (₹)" error={err}><input autoFocus className={inp} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Date (back dates allowed)"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Note"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {!gave && !entry.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cash} onChange={(e) => setCash(e.target.checked)} />I received money (add to cash book)</label>}
        {(gave || cash) && <Field label="Mode"><select className={inp} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{["Cash", "UPI", "Bank", "Cheque"].map((m) => <option key={m}>{m}</option>)}</select></Field>}
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP}>Save</button></div>
      </form>
    </Modal>
  );
}

export default function SupplierProfile() {
  const { id = "" } = useParams();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["supplier", id], queryFn: () => api.suppliers.get(id) });
  const { user } = useAuth();
  const [edit, setEdit] = useState(false);
  const [entry, setEntry] = useState<Editing | null>(null);
  const remove = useAction((x: { id: string; kind: "gave" | "got" }) => (x.kind === "gave" ? api.entries.removePayment(x.id) : api.entries.removeGot(x.id)), { keys: [["supplier"], ["suppliers"], ["cashbook"], ["dashboard"]], ok: "Entry deleted" });
  const tools = (e: Editing) => can(user?.role, "suppliers.pay") && e.id !== "saving" && (
    <span className="mt-1 flex justify-end gap-3">
      <button aria-label="Edit entry" className="p-1 text-muted" onClick={() => setEntry(e)}><Pencil size={14} /></button>
      <button aria-label="Delete entry" className="p-1 text-muted" disabled={remove.isPending} onClick={() => setDoomed({ id: e.id!, kind: e.kind })}><Trash2 size={14} /></button>
    </span>
  );
  const [doomed, setDoomed] = useState<{ id: string; kind: "gave" | "got" } | null>(null);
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
          <ReportButton label="Report" build={() => ({ ...partyEntries({ ledger, payments, invoices: [] }, "suppliers", [s]), title: `${s.name} report` })} />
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

      {can(user?.role, "suppliers.pay") && (
        <div className="grid grid-cols-2 gap-3">
          <button className="h-12 rounded-xl text-sm font-semibold text-white" style={{ background: "var(--bad)" }} onClick={() => setEntry({ kind: "gave" })}>You gave ₹</button>
          <button className="h-12 rounded-xl text-sm font-semibold text-white" style={{ background: "var(--ok)" }} onClick={() => setEntry({ kind: "got" })}>You got ₹</button>
        </div>
      )}
      <Panel title="Work ledger">
        {ledger.length === 0 ? <p className="py-6 text-center text-sm text-muted">No work entries yet. They appear here when this supplier is chosen on a production stage.</p> : (
          <ul>{ledger.map((l) => (
            <Row key={l.id}
              title={<span className={l.status === "cancelled" ? "line-through opacity-60" : ""}>{l.kind === "purchase" && l.purchaseId ? <Link to={`/billing/purchase/${l.purchaseId}`} className="hover:underline">{l.designNo} · Purchase</Link> : <>{l.designNo} · {l.stage}</>}</span>}
              sub={l.kind === "manual" ? `${shortDate(l.date)}${l.notes ? ` · ${l.notes}` : ""}` : l.kind === "purchase" ? `${shortDate(l.date)} · Purchase of ${num(l.qty)} units · ${money(l.amount)}` : `${shortDate(l.date)} · ${num(l.qty)} × ₹${l.rate} = ${money(l.amount)}`}
              right={l.status === "cancelled" ? <Badge tone="bad">Reversed</Badge> : <><p className="font-medium tabular-nums">{money(l.amount)}</p><p className="text-xs text-muted">Paid {money(l.paid)} · Due {money(l.outstanding)}</p>{l.kind === "manual" && tools({ kind: "got", id: l.id, amount: l.amount, date: l.date, note: l.notes })}</>} />
          ))}</ul>
        )}
      </Panel>
      <Panel title="Payments">
        {payments.length === 0 ? <p className="py-6 text-center text-sm text-muted">No payments recorded yet.</p> : (
          <ul>{payments.map((p) => <Row key={p.id} title={money(p.amount)} sub={`${shortDate(p.date)}${p.note ? ` · ${p.note}` : ""}`} right={<><Badge tone={p.ledgerId ? "ok" : "muted"}>{p.ledgerId ? "Linked to work" : "On account"}</Badge>{tools({ kind: "gave", id: p.id, amount: p.amount, date: p.date, note: p.note, method: p.method })}</>} />)}</ul>
        )}
      </Panel>
      {edit && <SupplierForm initial={{ ...s, ...totals } as SupplierRow} onClose={() => setEdit(false)} />}
      {entry && <EntryForm supplierId={s.id} entry={entry} onClose={() => setEntry(null)} />}
      {doomed && <Confirm title="Delete entry?" body="This also removes it from the cash book and changes the balance." label="Delete" danger onClose={() => setDoomed(null)} onConfirm={() => { remove.mutate(doomed); setDoomed(null); }} />}
    </div>
  );
}
