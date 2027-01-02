import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { InvoiceInput, InvoiceRow } from "../api/types";
import { calcLine, calcTotals } from "../lib/billing";
import { money, num, todayInput } from "../lib/format";
import { Skeleton } from "../components/ui";
import { area, bad, btnG, btnP, Field, inp, StateBox } from "../components/ui/kit";
import { BILL_KEYS } from "../lib/billKeys";
import { useAction } from "../components/ui/toast";

interface Line { key: string; itemId: string; qty: string; rate: string; discount: string; taxId: string }
const blank = (): Line => ({ key: Math.random().toString(36).slice(2), itemId: "", qty: "1", rate: "", discount: "0", taxId: "" });

function Editor({ initial }: { initial?: InvoiceRow }) {
  const nav = useNavigate();
  const stock = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const customers = useQuery({ queryKey: ["customers"], queryFn: api.customers.list });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  const [customerId, setCustomer] = useState(initial?.customerId ?? new URLSearchParams(window.location.search).get("customer") ?? "");
  const [date, setDate] = useState(initial?.date.slice(0, 10) ?? todayInput());
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [lines, setLines] = useState<Line[]>(initial ? initial.items.map((l) => ({ key: l.id, itemId: l.itemId, qty: String(l.qty), rate: String(l.rate), discount: String(l.discount), taxId: l.taxId ?? "" })) : [blank()]);
  const [err, setErr] = useState("");

  const items = stock.data ?? [];
  const taxes = settings.data?.taxes ?? [];
  const calc = lines.map((l) => {
    const tax = taxes.find((t) => t.id === l.taxId);
    return calcLine({ qty: Number(l.qty) || 0, rate: Number(l.rate) || 0, discount: Number(l.discount) || 0, taxRate: tax?.rate ?? 0, taxInclusive: tax?.inclusive ?? false });
  });
  const totals = calcTotals(calc);
  const set = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  const save = useAction((v: InvoiceInput) => (initial ? api.invoices.update(initial.id, v) : api.invoices.create(v)), { keys: BILL_KEYS, ok: initial ? "Bill saved" : "Draft created", done: (r) => nav(`/billing/${r.id}`) });
  const submit = () => {
    if (!customerId) return setErr("Choose a customer.");
    const filled = lines.filter((l) => l.itemId);
    if (!filled.length) return setErr("Add at least one item.");
    if (filled.some((l) => !(Number(l.qty) > 0))) return setErr("Every item needs a quantity above zero.");
    if (filled.some((l) => !(Number(l.discount) >= 0 && Number(l.discount) <= 100))) return setErr("Discount must be between 0 and 100.");
    setErr("");
    save.mutate({ customerId, date, notes: notes || undefined, items: filled.map((l) => ({ itemId: l.itemId, qty: Number(l.qty), rate: Number(l.rate) || 0, discount: Number(l.discount) || 0, taxId: l.taxId || undefined })) });
  };

  return (
    <div className="space-y-5">
      <Link to={initial ? `/billing/${initial.id}` : "/billing"} className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />{initial ? initial.no : "Billing"}</Link>
      <h1 className="text-3xl font-semibold tracking-tight">{initial ? `Edit ${initial.no}` : "Create bill"}</h1>
      <p className="-mt-3 text-sm text-muted">{initial?.status === "confirmed" ? "This bill is confirmed, so saving also corrects the stock." : "Saved as a draft. Stock is only deducted when you confirm the invoice."}</p>

      <section className="glass grid gap-4 rounded-2xl border p-5 md:grid-cols-2">
        <Field label="Customer"><select className={inp} value={customerId} onChange={(e) => setCustomer(e.target.value)}><option value="">Choose a customer…</option>{(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? `, ${c.city}` : ""}</option>)}</select></Field>
        <Field label="Invoice date"><input className={inp} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </section>

      <section className="space-y-3" aria-label="Items">
        {lines.map((l, n) => {
          const it = items.find((x) => x.id === l.itemId);
          const over = it && Number(l.qty) > it.qty;
          return (
            <div key={l.key} className="glass space-y-3 rounded-2xl border p-4">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <Field label={`Item ${n + 1}`}>
                    <select className={inp} value={l.itemId} onChange={(e) => { const x = items.find((i) => i.id === e.target.value); set(l.key, { itemId: e.target.value, rate: x ? String(x.sellingRate) : "" }); }}>
                      <option value="">Choose a stock item…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
                    </select>
                  </Field>
                </div>
                {lines.length > 1 && <button aria-label={`Remove item ${n + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="mt-6 grid h-11 w-11 place-items-center rounded-lg text-muted hover:bg-surface-2"><Trash2 size={18} /></button>}
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <Field label={`Quantity${it ? ` (${it.unit})` : ""}`}><input className={inp} inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /></Field>
                <Field label="Rate (₹)"><input className={inp} inputMode="decimal" value={l.rate} onChange={(e) => set(l.key, { rate: e.target.value })} /></Field>
                <Field label="Discount %"><input className={inp} inputMode="decimal" value={l.discount} onChange={(e) => set(l.key, { discount: e.target.value })} /></Field>
                <Field label="Tax"><select className={inp} value={l.taxId} onChange={(e) => set(l.key, { taxId: e.target.value })}><option value="">No tax</option>{taxes.map((t) => <option key={t.id} value={t.id}>{t.name}{t.inclusive ? " (incl.)" : ""}</option>)}</select></Field>
                <div className="col-span-2 md:col-span-1"><span className="mb-1.5 block text-xs font-medium text-muted">Line total</span><p className="flex h-11 items-center text-sm font-semibold tabular-nums">{money(calc[n].total)}</p></div>
              </div>
              {it && <p className="text-xs" style={over ? bad : undefined}>{over ? `Only ${num(it.qty)} ${it.unit} in stock. Confirming needs an authorized override.` : <span className="text-muted">In stock: {num(it.qty)} {it.unit}</span>}</p>}
            </div>
          );
        })}
        <button className={btnG} onClick={() => setLines((ls) => [...ls, blank()])}><Plus size={15} />Add item</button>
      </section>

      <section className="glass grid gap-5 rounded-2xl border p-5 md:grid-cols-2">
        <Field label="Notes"><textarea className={area} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <dl className="space-y-2 text-sm">
          {[["Subtotal", totals.subtotal], ["Discount", -totals.discountTotal], ["Tax", totals.taxTotal]].map(([k, v]) => <div key={k as string} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="tabular-nums">{money(v as number)}</dd></div>)}
          <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><dt>Grand total</dt><dd className="tabular-nums">{money(totals.total)}</dd></div>
        </dl>
      </section>

      {err && <p role="alert" className="text-sm" style={bad}>{err}</p>}
      <div className="flex justify-end gap-2"><button className={btnG} onClick={() => nav(-1)}>Cancel</button><button className={btnP} disabled={save.isPending} onClick={submit}>{save.isPending ? "Saving…" : initial?.status === "confirmed" ? "Save changes" : "Save as draft"}</button></div>
    </div>
  );
}

export default function InvoiceEditor() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => api.invoices.get(id!), enabled: !!id });
  if (id && q.isLoading) return <Skeleton className="h-96" />;
  if (id && (q.isError || !q.data)) return <StateBox kind="error" text="This invoice could not be loaded." onRetry={q.refetch} />;
  if (q.data && q.data.status === "cancelled") return <StateBox kind="empty" text="A cancelled bill can't be edited." />;
  return <Editor initial={q.data} />;
}
