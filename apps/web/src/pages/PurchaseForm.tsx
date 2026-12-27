import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import type { PayMethod, PurchaseLineInput } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import NewCategory from "../components/NewCategory";
import { Skeleton } from "../components/ui";
import { btnG, btnP, Field, inp, PhotoInput, StateBox } from "../components/ui/kit";
import { useAction, useToast } from "../components/ui/toast";
import { money, todayInput } from "../lib/format";
import { can } from "../lib/permissions";

const METHODS: PayMethod[] = ["Cash", "UPI", "Bank", "Cheque"];
interface Line { key: string; mode: "existing" | "new"; itemId: string; name: string; category: string; unit: string; sellingRate: string; qty: string; rate: string; photo?: string }
const blank = (): Line => ({ key: Math.random().toString(36).slice(2), mode: "existing", itemId: "", name: "", category: "", unit: "", sellingRate: "", qty: "", rate: "" });
const lineTotal = (l: Line) => (Number(l.qty) || 0) * (Number(l.rate) || 0);

/** Buying goods from a supplier. Saving it adds the goods to stock (with their photos) and the amount becomes money you owe the supplier. */
export default function PurchaseForm() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
  const stock = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const cats = useQuery({ queryKey: ["stock-categories"], queryFn: api.stock.categories });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  const [supplierId, setSupplierId] = useState("");
  const [date, setDate] = useState(todayInput());
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PayMethod>("Cash");
  const total = lines.reduce((s, l) => s + lineTotal(l), 0);
  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const create = useAction(async () => {
    const items: PurchaseLineInput[] = lines.map((l) => ({
      qty: Number(l.qty), rate: Number(l.rate), photo: l.photo?.startsWith("data:") ? l.photo : undefined,
      ...(l.mode === "existing" ? { itemId: l.itemId } : { newItem: { name: l.name, category: l.category, unit: l.unit, sellingRate: l.sellingRate ? Number(l.sellingRate) : undefined } }),
    }));
    return api.purchases.create({ supplierId, date: new Date(`${date}T${new Date().toTimeString().slice(0, 8)}`).toISOString(), notes: notes || undefined, items, paid: Number(paid) > 0 ? { amount: Number(paid), method } : undefined });
  }, { keys: [["purchases"], ["stock"], ["stock-categories"], ["suppliers"], ["supplier"], ["cashbook"], ["movements"], ["stock-statement"]], ok: "Purchase added, stock updated", done: (p) => nav(`/billing/purchase/${p.id}`) });

  const submit = () => {
    const problem = !supplierId ? "Choose the supplier."
      : lines.map((l, i) => (l.mode === "existing" && !l.itemId ? `Item ${i + 1}: choose a stock item.`
        : l.mode === "new" && l.name.trim().length < 2 ? `Item ${i + 1}: enter the item name.`
        : l.mode === "new" && (!l.category || !l.unit) ? `Item ${i + 1}: choose a category and a unit.`
        : !(Number(l.qty) > 0) ? `Item ${i + 1}: enter the quantity.`
        : !(Number(l.rate) >= 0) || l.rate === "" ? `Item ${i + 1}: enter the rate.` : "")).find(Boolean)
      ?? (Number(paid) > total + 0.005 ? "The amount paid is more than the purchase total." : "");
    if (problem) return toast(problem, "bad");
    create.mutate(undefined);
  };

  if (!can(user?.role, "purchases.create")) return <StateBox kind="empty" text="You don't have permission to record purchases." />;
  if (suppliers.isLoading || stock.isLoading) return <Skeleton className="h-64" />;
  if (!(suppliers.data ?? []).length) return <StateBox kind="empty" text="Add a supplier first (Parties > Suppliers), then record the purchase." />;

  return (
    <div className="space-y-5">
      <Link to="/billing?tab=purchases" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />Billing</Link>
      <header><h1 className="text-3xl font-semibold tracking-tight">Add purchase</h1><p className="text-sm text-muted">The goods are added to stock as soon as you save.</p></header>

      <section className="glass grid gap-4 rounded-2xl border p-5 sm:grid-cols-2">
        <Field label="Supplier"><select className={inp} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Choose…</option>{(suppliers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Date"><input className={inp} type="date" max={todayInput()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </section>

      {lines.map((l, i) => {
        const item = l.mode === "existing" ? (stock.data ?? []).find((x) => x.id === l.itemId) : undefined;
        return (
          <section key={l.key} className="glass space-y-4 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Item {i + 1}</h2>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label={`Item ${i + 1} type`}>
                  {([["existing", "From stock"], ["new", "New item"]] as const).map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={l.mode === k} onClick={() => set(l.key, { mode: k })} className={`h-8 rounded-md px-3 text-xs font-medium ${l.mode === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{label}</button>)}
                </div>
                {lines.length > 1 && <button type="button" aria-label={`Remove item ${i + 1}`} className="grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-surface-2" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 size={15} /></button>}
              </div>
            </div>
            {l.mode === "existing" ? (
              <Field label="Stock item">
                <select className={inp} value={l.itemId} onChange={(e) => { const it = (stock.data ?? []).find((x) => x.id === e.target.value); set(l.key, { itemId: e.target.value, rate: it && it.purchaseRate ? String(it.purchaseRate) : l.rate }); }}>
                  <option value="">Choose…</option>
                  {[...(stock.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.code}) · {x.qty} {x.unit} in stock</option>)}
                </select>
              </Field>
            ) : (
              <>
                <Field label="Item name"><input className={inp} value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} placeholder="Rayon fabric" /></Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category"><select className={inp} value={l.category} onChange={(e) => set(l.key, { category: e.target.value })}><option value="">Choose…</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}</select><NewCategory kind="stock" onCreated={(n) => { void cats.refetch().then(() => set(l.key, { category: n })); }} /></Field>
                  <Field label="Unit"><select className={inp} value={l.unit} onChange={(e) => set(l.key, { unit: e.target.value })}><option value="">Choose…</option>{(settings.data?.units ?? []).map((u) => <option key={u}>{u}</option>)}</select></Field>
                </div>
                <Field label="Selling rate (optional)"><input className={inp} inputMode="decimal" value={l.sellingRate} onChange={(e) => set(l.key, { sellingRate: e.target.value })} /></Field>
              </>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={`Quantity${item ? ` (${item.unit})` : ""}`}><input className={inp} inputMode="decimal" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /></Field>
              <Field label="Buying rate (₹)"><input className={inp} inputMode="decimal" value={l.rate} onChange={(e) => set(l.key, { rate: e.target.value })} /></Field>
              <div><p className="mb-1.5 text-sm font-medium">Amount</p><p className="flex h-11 items-center text-lg font-semibold tabular-nums">{money(lineTotal(l))}</p></div>
            </div>
            <div>
              <p className="mb-1.5 text-sm font-medium">Photo {item?.photo && !l.photo ? <span className="font-normal text-muted">(the item already has one)</span> : null}</p>
              <PhotoInput value={l.photo ?? item?.photo} onChange={(v) => set(l.key, { photo: v })} />
            </div>
          </section>
        );
      })}
      <button type="button" className={btnG} onClick={() => setLines((ls) => [...ls, blank()])}><Plus size={16} />Add another item</button>

      <section className="glass space-y-4 rounded-2xl border p-5">
        <Field label="Notes (optional)"><input className={inp} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Bill number, lot, remark" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Paid now (₹, optional)"><input className={inp} inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" /></Field>
          <Field label="Paid by"><select className={inp} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        </div>
        <div className="space-y-1 border-t border-border pt-3 text-sm">
          <div className="flex justify-between"><span className="text-muted">Total</span><b className="tabular-nums">{money(total)}</b></div>
          <div className="flex justify-between"><span className="text-muted">You will give the supplier</span><b className="tabular-nums" style={{ color: "var(--bad)" }}>{money(Math.max(0, total - (Number(paid) || 0)))}</b></div>
        </div>
      </section>
      <div className="flex justify-end gap-2"><Link to="/billing?tab=purchases" className={btnG}>Cancel</Link><button className={btnP} disabled={create.isPending} onClick={submit}>Save purchase</button></div>
    </div>
  );
}
