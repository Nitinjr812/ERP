import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { api, type EntryInput } from "../api";
import type { LedgerRow, PayMethod, SupplierPayment, Supplier, SupplierRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { inputDate, money, todayInput } from "../lib/format";
import { Skeleton } from "../components/ui";
import { btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction, useToast } from "../components/ui/toast";
import { SupplierForm } from "./Suppliers";
import PartyLedger from "../components/PartyLedger";
import { supplierLines, type Line } from "../lib/khata";

type Data = { supplier: Supplier; ledger: LedgerRow[]; payments: SupplierPayment[]; totals: { work: number; paid: number; outstanding: number } };
type Editing = { kind: "gave" | "got"; id?: string; amount?: number; date?: string; note?: string; method?: PayMethod };

function EntryForm({ supplierId, entry, onClose, onDelete }: { supplierId: string; entry: Editing; onClose: () => void; onDelete: () => void }) {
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
        <div className="flex justify-end gap-2">{entry.id && <button type="button" className={`${btnG} mr-auto`} onClick={onDelete}><Trash2 size={15} />Delete</button>}<button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP}>Save</button></div>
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
  const [doomed, setDoomed] = useState<{ id: string; kind: "gave" | "got" } | null>(null);
  if (isLoading) return <Skeleton className="h-64" />;
  if (isError || !data) return <StateBox kind="error" text="This supplier could not be loaded." onRetry={refetch} />;
  const { supplier: s, ledger, payments, totals } = data;
  const pay = can(user?.role, "suppliers.pay");
  // Payments and typed-in entries open for editing; design work and purchases open their own page.
  const openEntry = (l: Line) => {
    if (!pay || (l.kind !== "pay" && l.kind !== "manual")) return false;
    const p = payments.find((x) => x.id === l.id);
    setEntry({ kind: l.kind === "pay" ? "gave" : "got", id: l.id, amount: l.gave || l.got, date: l.date, note: l.label, method: p?.method });
    return true;
  };

  return (
    <PartyLedger name={s.name} kind="Supplier" phone={s.phone} photo={s.photo} back="/parties?tab=suppliers" lines={supplierLines(ledger, payments)}
      onSettings={() => setEdit(true)} onGave={pay ? () => setEntry({ kind: "gave" }) : undefined} onGot={pay ? () => setEntry({ kind: "got" }) : undefined} onOpen={openEntry}>
      {s.notes && <p className="glass mt-3 rounded-xl border px-4 py-3 text-sm">{s.notes}</p>}
      {edit && <SupplierForm initial={{ ...s, ...totals } as SupplierRow} onClose={() => setEdit(false)} />}
      {entry && <EntryForm supplierId={s.id} entry={entry} onClose={() => setEntry(null)} onDelete={() => { setDoomed({ id: entry.id!, kind: entry.kind }); setEntry(null); }} />}
      {doomed && <Confirm title="Delete entry?" body="This also removes it from the cash book and changes the balance." label="Delete" danger onClose={() => setDoomed(null)} onConfirm={() => { remove.mutate(doomed); setDoomed(null); }} />}
    </PartyLedger>
  );
}
