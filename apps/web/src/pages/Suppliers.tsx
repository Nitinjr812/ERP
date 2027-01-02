import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { ROW_CLICK, rowLink } from "../lib/rowLink";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Plus, Search, Tags } from "lucide-react";
import { api } from "../api";
import type { SupplierRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { money } from "../lib/format";
import { Badge, Skeleton } from "../components/ui";
import NewCategory from "../components/NewCategory";
import { area, Avatar, btnG, btnP, Field, inp, Modal, PhotoInput, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { ReportButton, SortSelect, SummaryStrip, sortBy } from "../components/ui/report";
import { partyReport } from "../lib/partyReport";
import PeriodPicker from "../components/PeriodPicker";
import { periodText, type Period } from "../lib/khata";
import type { ReportTable } from "../lib/exportReport";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the supplier's name"),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,15}$/, "Enter a valid phone number"),
  category: z.string().min(1, "Choose a category"),
  address: z.string().trim(), notes: z.string().trim(),
});
type F = z.infer<typeof schema>;
const KEYS = [["suppliers"], ["supplier"], ["dashboard"]];

export function SupplierForm({ initial, onClose }: { initial?: SupplierRow; onClose: () => void }) {
  const cats = useQuery({ queryKey: ["supplier-categories"], queryFn: api.suppliers.categories });
  const [photo, setPhoto] = useState(initial?.photo);
  const [newCat, setNewCat] = useState("");
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<F>({
    resolver: zodResolver(schema),
    defaultValues: { name: initial?.name ?? "", phone: initial?.phone ?? "", category: initial?.category ?? "", address: initial?.address ?? "", notes: initial?.notes ?? "" },
  });
  // choose the category that was just created, once it is really in the dropdown
  useEffect(() => { if (newCat && cats.data?.includes(newCat)) { setValue("category", newCat, { shouldValidate: true }); setNewCat(""); } }, [newCat, cats.data, setValue]);
  const save = useAction((v: F) => (initial ? api.suppliers.update(initial.id, { ...v, photo }) : api.suppliers.create({ ...v, photo })), { keys: KEYS, ok: initial ? "Supplier updated" : "Supplier added", done: onClose });
  return (
    <Modal hidden={save.isPending} title={initial ? "Edit supplier" : "Add supplier"} onClose={onClose}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <PhotoInput value={photo} onChange={setPhoto} />
        <Field label="Supplier name" error={errors.name?.message}><input className={inp} {...register("name")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number" error={errors.phone?.message}><input className={inp} inputMode="tel" {...register("phone")} /></Field>
          <Field label="Category" error={errors.category?.message}>
            <select className={inp} {...register("category")}><option value="">Choose…</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}</select>
            <NewCategory kind="supplier" onCreated={(n) => { setNewCat(n); void cats.refetch(); }} />
          </Field>
        </div>
        <Field label="Address"><textarea className={area} rows={2} {...register("address")} /></Field>
        <Field label="Notes"><textarea className={area} rows={2} {...register("notes")} /></Field>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnG} onClick={onClose}>Cancel</button>
          <button className={btnP} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save supplier"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Categories({ onClose }: { onClose: () => void }) {
  const cats = useQuery({ queryKey: ["supplier-categories"], queryFn: api.suppliers.categories });
  const [name, setName] = useState("");
  const add = useAction((n: string) => api.suppliers.addCategory(n), { keys: [["supplier-categories"]], ok: "Category added", done: () => setName("") });
  return (
    <Modal title="Supplier categories" onClose={onClose}>
      <div className="flex flex-wrap gap-2">{(cats.data ?? []).map((c) => <Badge key={c} tone="muted">{c}</Badge>)}</div>
      <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(name); }}>
        <input className={inp} placeholder="New category, e.g. Dyeing" value={name} onChange={(e) => setName(e.target.value)} aria-label="New category name" />
        <button className={btnP} disabled={add.isPending}>Add</button>
      </form>
    </Modal>
  );
}

/** `embedded`: shown inside the Parties screen, which already has the page title. */
export default function Suppliers({ embedded = false, summary }: { embedded?: boolean; summary?: ReactNode } = {}) {
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
  const cats = useQuery({ queryKey: ["supplier-categories"], queryFn: api.suppliers.categories });
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState<SupplierRow | "new" | null>(null);
  const [showCats, setShowCats] = useState(false);
  const [sort, setSort] = useState("az");
  const all = data ?? [];
  const filtered = all.filter((s) => (!cat || s.category === cat) && `${s.name} ${s.phone}`.toLowerCase().includes(q.toLowerCase()));
  const rows = sortBy(filtered, sort, (s) => s.name, (s) => s.outstanding, (s) => s.createdAt);
  const toGive = all.reduce((s, x) => s + x.outstanding, 0);
  const [details, setDetails] = useState(false);
  const [period, setPeriod] = useState<Period>({ from: "", to: "" });
  const full = useQuery({ queryKey: ["reports"], queryFn: api.reports.data, enabled: details || !!(period.from || period.to) });
  const build = (): ReportTable => partyReport("suppliers", rows.map((s) => ({ id: s.id, name: s.name, details: [s.category, s.phone].filter(Boolean).join(" · "), outstanding: s.outstanding })), period, details, full.data);

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div>{!embedded && <h1 className="text-3xl font-semibold tracking-tight">Suppliers</h1>}<p className="text-sm text-muted">{all.length} {embedded ? "suppliers" : "in total"}</p></div>
        <div className="flex gap-2">
          {can(user?.role, "suppliers.categories") && <button className={btnG} onClick={() => setShowCats(true)}><Tags size={16} /><span className="hidden sm:inline">Categories</span></button>}
          <button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add supplier</button>
        </div>
      </header>
      {embedded ? summary : <SummaryStrip reportsTo="/reports?tab=suppliers" items={[{ label: "You will give", value: money(toGive), tone: "bad" }, { label: "Total work", value: money(all.reduce((s, x) => s + x.work, 0)) }, { label: "Paid so far", value: money(all.reduce((s, x) => s + x.paid, 0)) }]} />}
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-3"><ReportButton build={build} />{can(user?.role, "reports.view") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />Include entry details</label>}</div><SortSelect value={sort} onChange={setSort} modes={["az", "za", "high", "low", "new"]} /></div>
      {can(user?.role, "reports.view") && <details className="glass rounded-xl border px-4 py-3"><summary className="cursor-pointer text-sm font-medium">Download dates: {periodText(period)}</summary><div className="mt-3 max-w-md"><PeriodPicker value={period} onChange={setPeriod} /></div></details>}
      <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
        <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" />
          <input className={`${inp} pl-9`} placeholder="Search by name or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search suppliers" /></div>
        <select className={inp} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      {isError && <StateBox kind="error" text="Suppliers could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text={all.length ? "No suppliers match your filters." : "No suppliers yet. Add your first supplier."} action={!all.length && <button className={btnP} onClick={() => setForm("new")}>Add supplier</button>} />}
      {rows.length > 0 && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((s) => (
            <li key={s.id} {...rowLink(nav, `/suppliers/${s.id}`)} className={`flex items-center gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
              <Link to={`/suppliers/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={s.name} src={s.photo} />
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{s.name}</span><span className="block truncate text-xs text-muted">{s.category} · {s.phone}</span></span>
              </Link>
              <span className="text-right"><span className="block text-sm font-medium tabular-nums" style={s.outstanding > 0 ? { color: "var(--warn)" } : undefined}>{money(s.outstanding)}</span><span className="block text-xs text-muted">outstanding</span></span>
              <button aria-label={`Edit ${s.name}`} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setForm(s)}><Pencil size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {form && <SupplierForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
      {showCats && <Categories onClose={() => setShowCats(false)} />}
    </div>
  );
}
