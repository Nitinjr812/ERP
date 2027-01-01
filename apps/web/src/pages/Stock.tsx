import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router-dom";
import { ArrowDownToLine, ArrowUpFromLine, FileText, History, Pencil, Plus, Search, Tags } from "lucide-react";
import { ROW_CLICK, rowLink } from "../lib/rowLink";
import { api } from "../api";
import type { MovementType, StockItem } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { dateTime, inputDate, money, num } from "../lib/format";
import { Badge, Skeleton } from "../components/ui";
import NewCategory from "../components/NewCategory";
import { area, Avatar, bad, btnG, btnP, Field, inp, Modal, PhotoInput, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { ReportButton, SortSelect, SummaryStrip, sortBy } from "../components/ui/report";
import { inr, type ReportTable } from "../lib/exportReport";

const UNITS = ["pcs", "meters", "rolls", "kg", "sets", "boxes"];
const KEYS = [["stock"], ["movements"], ["dashboard"]];
const LABEL: Record<MovementType, string> = { in: "Stock in", out: "Stock out", sale: "Sale", sale_cancel: "Sale cancelled", return: "Sales return", production: "Production", };
const MTONE: Record<MovementType, "ok" | "warn" | "bad" | "muted"> = { in: "ok", out: "warn", sale: "warn", sale_cancel: "ok", return: "ok", production: "ok" };
const numStr = z.string().regex(/^\d+(\.\d+)?$/, "Enter a number");

const schema = z.object({
  name: z.string().trim().min(2, "Enter the item name"),
  code: z.string().trim().regex(/^[A-Za-z0-9\-_.]{2,}$/, "Use letters, numbers, - or _"),
  category: z.string().min(1, "Choose a category"), unit: z.string().min(1),
  min: numStr, purchaseRate: numStr, sellingRate: numStr, openingQty: z.string().regex(/^(\d+(\.\d+)?)?$/, "Enter a number"),
  designNo: z.string().trim(), notes: z.string().trim(),
});
type F = z.infer<typeof schema>;

function ItemForm({ initial, onClose }: { initial?: StockItem; onClose: () => void }) {
  const cats = useQuery({ queryKey: ["stock-categories"], queryFn: api.stock.categories });
  const [photo, setPhoto] = useState(initial?.photo);
  const [newCat, setNewCat] = useState("");
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<F>({
    resolver: zodResolver(schema),
    defaultValues: { name: initial?.name ?? "", code: initial?.code ?? "", category: initial?.category ?? "", unit: initial?.unit ?? "pcs", min: String(initial?.min ?? 0), purchaseRate: String(initial?.purchaseRate ?? 0), sellingRate: String(initial?.sellingRate ?? 0), openingQty: "", designNo: initial?.designNo ?? "", notes: initial?.notes ?? "" },
  });
  // choose the category that was just created, once it is really in the dropdown
  useEffect(() => { if (newCat && cats.data?.includes(newCat)) { setValue("category", newCat, { shouldValidate: true }); setNewCat(""); } }, [newCat, cats.data, setValue]);
  useEffect(() => { if (!initial && settings.data) setValue("min", String(settings.data.lowStockDefault)); }, [initial, settings.data, setValue]);
  const save = useAction(async (v: F) => {
    const base = { name: v.name, code: v.code, category: v.category, unit: v.unit, min: Number(v.min), purchaseRate: Number(v.purchaseRate), sellingRate: Number(v.sellingRate), designNo: v.designNo || undefined, notes: v.notes || undefined, photo };
    await (initial ? api.stock.update(initial.id, base) : api.stock.create({ ...base, openingQty: v.openingQty ? Number(v.openingQty) : undefined }));
  }, { keys: [...KEYS, ["stock-categories"]], ok: initial ? "Item updated" : "Item added", done: onClose });
  return (
    <Modal hidden={save.isPending} title={initial ? "Edit item" : "Add stock item"} onClose={onClose} wide>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <PhotoInput value={photo} onChange={setPhoto} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Item name" error={errors.name?.message}><input className={inp} {...register("name")} /></Field>
          <Field label="Item code (unique)" error={errors.code?.message}><input className={inp} {...register("code")} /></Field>
          <Field label="Category" error={errors.category?.message}><select className={inp} {...register("category")}><option value="">Choose…</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}</select><NewCategory kind="stock" onCreated={(n) => { setNewCat(n); void cats.refetch(); }} /></Field>
          <Field label="Unit"><select className={inp} {...register("unit")}>{(settings.data?.units ?? UNITS).map((u) => <option key={u}>{u}</option>)}</select></Field>
          <Field label="Purchase rate (₹)" error={errors.purchaseRate?.message}><input className={inp} inputMode="decimal" {...register("purchaseRate")} /></Field>
          <Field label="Selling rate (₹)" error={errors.sellingRate?.message}><input className={inp} inputMode="decimal" {...register("sellingRate")} /></Field>
          <Field label="Low-stock level" error={errors.min?.message}><input className={inp} inputMode="decimal" {...register("min")} /></Field>
          <Field label="Design number (optional)"><input className={inp} placeholder="D-1001" {...register("designNo")} /></Field>
        </div>
        {!initial && <Field label="Opening quantity" error={errors.openingQty?.message}><input className={inp} inputMode="decimal" {...register("openingQty")} /></Field>}
        <Field label="Notes"><textarea className={area} rows={2} {...register("notes")} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save item"}</button></div>
      </form>
    </Modal>
  );
}

function MoveForm({ item, kind, onClose }: { item: StockItem; kind: "in" | "out"; onClose: () => void }) {
  const { user } = useAuth();
  const [qty, setQty] = useState("");
  const [noteTxt, setNote] = useState("");
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const short = kind === "out" && Number(qty) > item.qty;
  const mv = useAction(() => api.stock.move(item.id, { kind, qty: Number(qty), note: noteTxt || undefined, override: short && override ? { reason } : undefined }), { keys: KEYS, ok: kind === "in" ? "Stock added" : "Stock removed", done: onClose });
  return (
    <Modal hidden={mv.isPending} title={`${kind === "in" ? "Stock in" : "Stock out"}: ${item.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!(Number(qty) > 0)) return setErr("Enter a quantity greater than zero."); if (short && (!override || reason.trim().length < 3)) return setErr(`Only ${num(item.qty)} ${item.unit} available.${can(user?.role, "stock.override") ? " Authorize the override and give a reason to continue." : ""}`); setErr(""); mv.mutate(undefined); }}>
        <p className="text-sm text-muted">Current stock: <b className="text-fg">{num(item.qty)} {item.unit}</b></p>
        <Field label={`Quantity (${item.unit})`}><input className={inp} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Note"><input className={inp} value={noteTxt} onChange={(e) => setNote(e.target.value)} placeholder="Supplier, reason, reference…" /></Field>
        {short && can(user?.role, "stock.override") && (
          <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />Authorize negative stock</label>
            {override && <input className={inp} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />}
          </div>
        )}
        {err && <p role="alert" className="text-sm" style={bad}>{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={mv.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}

function Categories({ onClose }: { onClose: () => void }) {
  const cats = useQuery({ queryKey: ["stock-categories"], queryFn: api.stock.categories });
  const [name, setName] = useState("");
  const add = useAction((n: string) => api.stock.addCategory(n), { keys: [["stock-categories"]], ok: "Category added", done: () => setName("") });
  return (
    <Modal title="Stock categories" onClose={onClose}>
      <div className="flex flex-wrap gap-2">{(cats.data ?? []).map((c) => <Badge key={c} tone="muted">{c}</Badge>)}</div>
      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(name); }}>
        <input className={inp} placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} aria-label="New category name" />
        <button className={btnP} disabled={add.isPending}>Add</button>
      </form>
    </Modal>
  );
}

function MovementList({ itemId }: { itemId?: string }) {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["movements"], queryFn: api.stock.movements });
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const rows = (data ?? []).filter((x) => (!itemId || x.itemId === itemId) && (!type || x.type === type) && `${x.itemName} ${x.itemCode} ${x.sourceType}`.toLowerCase().includes(q.toLowerCase()) && (!from || inputDate(x.date) >= from) && (!to || inputDate(x.date) <= to));
  return (
    <div className="space-y-3">
      {!itemId && (
        <div className="grid gap-3 md:grid-cols-[1fr_180px_150px_150px]">
          <input className={inp} placeholder="Search item or reference" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search movements" />
          <select className={inp} value={type} onChange={(e) => setType(e.target.value)} aria-label="Movement type"><option value="">All types</option>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input className={inp} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input className={inp} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        </div>
      )}
      {isLoading && <Skeleton className="h-40" />}
      {isError && <StateBox kind="error" text="Movements could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text="No stock movements match." />}
      {rows.length > 0 && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 first:border-t-0">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{itemId ? LABEL[x.type] : x.itemName}</p>
                <p className="truncate text-xs text-muted">{dateTime(x.date)} · {x.by} · {x.sourceType} #{x.sourceId.slice(0, 6)}{x.note ? ` · ${x.note}` : ""}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold tabular-nums" style={{ color: x.qty > 0 ? "var(--ok)" : "var(--warn)" }}>{x.qty > 0 ? "+" : ""}{num(x.qty)} {x.unit}</p>
                <p className="text-xs text-muted">{itemId ? `Balance ${num(x.balanceAfter)}` : <Badge tone={MTONE[x.type]}>{LABEL[x.type]}</Badge>}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Stock() {
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const cats = useQuery({ queryKey: ["stock-categories"], queryFn: api.stock.categories });
  const { user } = useAuth();
  const manage = can(user?.role, "stock.manage");
  const [tab, setTab] = useState<"items" | "moves" | "design">("items");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [low, setLow] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [form, setForm] = useState<StockItem | "new" | null>(null);
  const [move, setMove] = useState<{ item: StockItem; kind: "in" | "out" } | null>(null);
  const [hist, setHist] = useState<StockItem | null>(null);
  const [showCats, setShowCats] = useState(false);
  const [sort, setSort] = useState("az");

  const all = data ?? [];
  const filtered = all.filter((i) => (!cat || i.category === cat) && (!low || i.qty < i.min) && `${i.name} ${i.code} ${i.designNo ?? ""}`.toLowerCase().includes(q.toLowerCase()) && (!from || inputDate(i.createdAt) >= from) && (!to || inputDate(i.createdAt) <= to));
  const lowCount = all.filter((i) => i.qty < i.min).length;
  const byDesign = all.filter((i) => i.designNo).sort((a, b) => a.designNo!.localeCompare(b.designNo!));
  const rows = sortBy(filtered, sort, (i) => i.name, (i) => i.qty * i.purchaseRate, (i) => i.createdAt);
  const costValue = all.reduce((s, i) => s + i.qty * i.purchaseRate, 0);
  const sellValue = all.reduce((s, i) => s + i.qty * i.sellingRate, 0);
  const [opt, setOpt] = useState({ value: true, mtr: true, details: false });
  const moves = useQuery({ queryKey: ["movements"], queryFn: api.stock.movements, enabled: opt.details });
  // Balance is always in the report; value, meter in/out and entry details are the user's choice.
  const build = (): ReportTable => {
    const head = ["Item", "Code", ...(opt.details ? ["Date", "Entry"] : []), ...(opt.mtr ? (opt.details ? ["In", "Out"] : ["Purchase rate"]) : []), "Balance", "Unit", ...(opt.value ? ["Value"] : [])];
    let out: (string | number)[][];
    if (opt.details) {
      if (!moves.data) throw new Error("Entry details are still loading. Try again in a moment.");
      out = rows.flatMap((i) => moves.data!.filter((m) => m.itemId === i.id).sort((a, b) => a.date.localeCompare(b.date))
        .map((m) => [i.name, i.code, inputDate(m.date), LABEL[m.type] ?? m.type, ...(opt.mtr ? [m.qty > 0 ? m.qty : "", m.qty < 0 ? -m.qty : ""] : []), m.balanceAfter, i.unit, ...(opt.value ? [m.balanceAfter * i.purchaseRate] : [])]));
    } else out = rows.map((i) => [i.name, i.code, ...(opt.mtr ? [i.purchaseRate] : []), i.qty, i.unit, ...(opt.value ? [i.qty * i.purchaseRate] : [])]);
    const meters = rows.filter((i) => i.unit === "meters").reduce((s, i) => s + i.qty, 0);
    const moneyCols = head.flatMap((c, n) => (c === "Value" || c === "Purchase rate" ? [n] : []));
    return { title: "Stock report", subtitle: `${rows.length} items`, columns: head, rows: out, moneyCols, photos: opt.details ? undefined : rows.map((i) => i.photo), summary: [["Balance (meters)", num(meters)], ...(opt.value ? [["Stock value at cost", inr(rows.reduce((s, i) => s + i.qty * i.purchaseRate, 0))] as [string, string]] : [])] };
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div><h1 className="text-3xl font-semibold tracking-tight">Stock</h1><p className="text-sm text-muted">{all.length} items · {lowCount} low</p></div>
        {manage && <div className="flex gap-2">
          <button className={btnG} onClick={() => setShowCats(true)}><Tags size={16} /><span className="hidden sm:inline">Categories</span></button>
          <button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add item</button>
        </div>}
      </header>
      <SummaryStrip reportsTo="/reports?tab=stock" items={[{ label: "Money in stock (cost)", value: money(costValue) }, { label: "Stock value (selling)", value: money(sellValue), tone: "ok" }, { label: "Total quantity", value: num(all.reduce((s, i) => s + i.qty, 0)) }, { label: "Low stock items", value: String(lowCount), tone: lowCount ? "bad" : undefined }]} />
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-3"><ReportButton build={build} />{([["value", "Value"], ["mtr", "Meter / rate"], ["details", "Entry details"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={opt[k]} onChange={(e) => setOpt({ ...opt, [k]: e.target.checked })} />{l}</label>)}</div><SortSelect value={sort} onChange={setSort} modes={["az", "za", "high", "low", "new"]} /></div>

      <div className="glass inline-flex rounded-xl border p-1" role="tablist">
        {([["items", "Overview"], ["moves", "Movements"], ["design", "Design-wise"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-9 rounded-lg px-4 text-sm font-medium ${tab === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{l}</button>
        ))}
      </div>

      {tab === "moves" && <MovementList />}

      {tab === "design" && (
        byDesign.length === 0 ? <StateBox kind="empty" text="No stock is linked to a design yet." /> : (
          <ul className="glass overflow-hidden rounded-2xl border">
            {byDesign.map((i) => (
              <li key={i.id} {...rowLink(nav, `/stock/${i.id}`)} className={`flex items-center justify-between gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
                <div><p className="text-sm font-medium">{i.designNo} · {i.name}</p><p className="text-xs text-muted">{i.code}</p></div>
                <div className="flex items-center gap-3"><span className="text-sm font-semibold tabular-nums">{num(i.qty)} {i.unit}</span><Link to={`/stock/${i.id}`} className={btnG}><FileText size={15} />Statement</Link></div>
              </li>
            ))}
          </ul>
        )
      )}

      {tab === "items" && (
        <>
          <div className="grid gap-3 md:grid-cols-[1fr_200px_150px_150px]">
            <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" /><input className={`${inp} pl-9`} placeholder="Search name, code or design number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search stock" /></div>
            <select className={inp} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}</select>
            <input className={inp} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Added from" />
            <input className={inp} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Added to" />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} />Show only low stock</label>

          {isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
          {isError && <StateBox kind="error" text="Stock could not be loaded." onRetry={refetch} />}
          {data && rows.length === 0 && <StateBox kind="empty" text={all.length ? "No items match your filters." : "No stock items yet."} action={manage && !all.length && <button className={btnP} onClick={() => setForm("new")}>Add item</button>} />}
          {rows.length > 0 && (
            <ul className="glass overflow-hidden rounded-2xl border">
              {rows.map((i) => (
                <li key={i.id} {...rowLink(nav, `/stock/${i.id}`)} className={`flex flex-wrap items-center gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
                  <Avatar name={i.name} src={i.photo} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="truncate text-xs text-muted">{i.code} · {i.category}{i.designNo ? ` · ${i.designNo}` : ""} · sells at {money(i.sellingRate)}</p>
                  </div>
                  <div className="text-right"><p className="text-sm font-semibold tabular-nums">{num(i.qty)} {i.unit}</p>{i.qty < i.min ? <Badge tone="bad">Low · min {num(i.min)}</Badge> : <span className="text-xs text-muted">min {num(i.min)}</span>}</div>
                  <div className="flex gap-1">
                    {manage && <button aria-label={`Stock in ${i.name}`} title="Stock in" className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setMove({ item: i, kind: "in" })}><ArrowDownToLine size={16} /></button>}
                    {manage && <button aria-label={`Stock out ${i.name}`} title="Stock out" className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setMove({ item: i, kind: "out" })}><ArrowUpFromLine size={16} /></button>}
                    <button aria-label={`History ${i.name}`} title="History" className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setHist(i)}><History size={16} /></button>
                    {manage && <button aria-label={`Edit ${i.name}`} title="Edit" className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setForm(i)}><Pencil size={16} /></button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {form && <ItemForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
      {move && <MoveForm item={move.item} kind={move.kind} onClose={() => setMove(null)} />}
      {hist && <Modal title={`History: ${hist.name}`} onClose={() => setHist(null)} wide><MovementList itemId={hist.id} /></Modal>}
      {showCats && <Categories onClose={() => setShowCats(false)} />}
    </div>
  );
}
