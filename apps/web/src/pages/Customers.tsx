import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { ROW_CLICK, rowLink } from "../lib/rowLink";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api } from "../api";
import type { CustomerRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { money } from "../lib/format";
import { Skeleton } from "../components/ui";
import { area, btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { ReportButton, SortSelect, SummaryStrip, sortBy } from "../components/ui/report";
import { partyReport } from "../lib/partyReport";
import PeriodPicker from "../components/PeriodPicker";
import { periodText, type Period } from "../lib/khata";
import type { ReportTable } from "../lib/exportReport";

const phone = z.string().trim().regex(/^[0-9+\-\s]{7,15}$/, "Enter a valid phone number");
const schema = z.object({
  name: z.string().trim().min(2, "Enter the customer's name"),
  phone,
  altPhone: z.string().trim().regex(/^([0-9+\-\s]{7,15})?$/, "Enter a valid phone number"),
  city: z.string().trim(), address: z.string().trim(), business: z.string().trim(), notes: z.string().trim(),
});
type F = z.infer<typeof schema>;
const KEYS = [["customers"], ["customer"], ["dashboard"]];

export function CustomerForm({ initial, onClose }: { initial?: CustomerRow; onClose: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm<F>({
    resolver: zodResolver(schema),
    defaultValues: { name: initial?.name ?? "", phone: initial?.phone ?? "", altPhone: initial?.altPhone ?? "", city: initial?.city ?? "", address: initial?.address ?? "", business: initial?.business ?? "", notes: initial?.notes ?? "" },
  });
  const save = useAction((v: F) => (initial ? api.customers.update(initial.id, v) : api.customers.create(v)), { keys: KEYS, ok: initial ? "Customer updated" : "Customer added", done: onClose });
  return (
    <Modal hidden={save.isPending} title={initial ? "Edit customer" : "Add customer"} onClose={onClose}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <Field label="Customer name" error={errors.name?.message}><input className={inp} {...register("name")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number" error={errors.phone?.message}><input className={inp} inputMode="tel" {...register("phone")} /></Field>
          <Field label="Alternate phone" error={errors.altPhone?.message}><input className={inp} inputMode="tel" {...register("altPhone")} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City"><input className={inp} {...register("city")} /></Field>
          <Field label="Business details"><input className={inp} {...register("business")} /></Field>
        </div>
        <Field label="Address"><textarea className={area} rows={2} {...register("address")} /></Field>
        <Field label="Notes"><textarea className={area} rows={2} {...register("notes")} /></Field>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnG} onClick={onClose}>Cancel</button>
          <button className={btnP} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save customer"}</button>
        </div>
      </form>
    </Modal>
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** `embedded`: shown inside the Parties screen, which already has the page title. */
export default function Customers({ embedded = false, summary }: { embedded?: boolean; summary?: ReactNode } = {}) {
  const nav = useNavigate();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["customers"], queryFn: api.customers.list });
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [letter, setLetter] = useState("All");
  const [sort, setSort] = useState("az");
  const [form, setForm] = useState<CustomerRow | "new" | null>(null);
  const [del, setDel] = useState<CustomerRow | null>(null);
  const qc = useQueryClient();
  const remove = useAction((id: string) => api.customers.remove(id), { keys: KEYS, ok: "Customer deleted", done: () => setDel(null) });

  const all = data ?? [];
  const have = new Set(all.map((c) => c.name[0]?.toUpperCase()));
  const filtered = all.filter((c) => (letter === "All" || c.name.toUpperCase().startsWith(letter)) && `${c.name} ${c.phone} ${c.city} ${c.business ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const rows = sortBy(filtered, sort, (c) => c.name, (c) => c.outstanding, (c) => c.createdAt);
  const toGet = all.reduce((s, c) => s + c.outstanding, 0);
  const [details, setDetails] = useState(false);
  const [period, setPeriod] = useState<Period>({ from: "", to: "" });
  const full = useQuery({ queryKey: ["reports"], queryFn: api.reports.data, enabled: details || !!(period.from || period.to) });
  const build = (): ReportTable => partyReport("customers", rows.map((c) => ({ id: c.id, name: c.name, details: [c.city, c.phone].filter(Boolean).join(" · "), outstanding: c.outstanding })), period, details, full.data);

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div>{!embedded && <h1 className="text-3xl font-semibold tracking-tight">Customers</h1>}<p className="text-sm text-muted">{all.length} {embedded ? "customers" : "in total"}</p></div>
        <button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add customer</button>
      </header>
      {embedded ? summary : <SummaryStrip reportsTo="/reports?tab=customers" items={[{ label: "You will get", value: money(toGet), tone: "ok" }, { label: "Total sales", value: money(all.reduce((s, c) => s + c.totalSales, 0)) }, { label: "Customers", value: String(all.length) }]} />}
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-3"><ReportButton build={build} />{can(user?.role, "reports.view") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />Include entry details</label>}</div><SortSelect value={sort} onChange={setSort} modes={["az", "za", "high", "low", "new"]} /></div>
      {can(user?.role, "reports.view") && <details className="glass rounded-xl border px-4 py-3"><summary className="cursor-pointer text-sm font-medium">Download dates: {periodText(period)}</summary><div className="mt-3 max-w-md"><PeriodPicker value={period} onChange={setPeriod} /></div></details>}

      <div className="relative">
        <Search size={16} className="absolute left-3 top-3.5 text-muted" />
        <input className={`${inp} pl-9`} placeholder="Search by name, phone, city or business" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by first letter">
        {["All", ...LETTERS].map((l) => {
          const off = l !== "All" && !have.has(l);
          return <button key={l} disabled={off} onClick={() => setLetter(l)} className={`h-8 min-w-8 shrink-0 rounded-md px-2 text-xs font-medium ${letter === l ? "bg-accent text-accent-fg" : "glass border"} disabled:opacity-30`}>{l}</button>;
        })}
      </div>

      {isLoading && <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      {isError && <StateBox kind="error" text="Customers could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && (
        <StateBox kind="empty" text={all.length ? "No customers match your search." : "No customers yet. Add your first customer."}
          action={!all.length && <button className={btnP} onClick={() => setForm("new")}>Add customer</button>} />
      )}
      {rows.length > 0 && (
        <div className="glass overflow-hidden rounded-2xl border">
          <div className="hidden grid-cols-[2fr_1.2fr_1fr_1fr_88px] gap-4 border-b border-border px-5 py-3 text-xs text-muted md:grid">
            <span>Customer</span><span>Phone</span><span className="text-right">Total sales</span><span className="text-right">Outstanding</span><span />
          </div>
          <ul>
            {rows.map((c) => (
              <li key={c.id} {...rowLink(nav, `/customers/${c.id}`)} className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-border px-5 py-3.5 first:border-t-0 md:grid-cols-[2fr_1.2fr_1fr_1fr_88px] ${ROW_CLICK}`}>
                <Link to={`/customers/${c.id}`} className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="truncate text-xs text-muted">{[c.city, c.business].filter(Boolean).join(" · ") || "No details"}<span className="md:hidden"> · {c.phone}</span></p>
                </Link>
                <span className="hidden text-sm md:block">{c.phone}</span>
                <span className="hidden text-right text-sm tabular-nums md:block">{money(c.totalSales)}</span>
                <span className="text-right text-sm font-medium tabular-nums" style={c.outstanding > 0 ? { color: "var(--warn)" } : undefined}>{money(c.outstanding)}</span>
                <span className="col-span-full flex justify-end gap-1 md:col-span-1">
                  <button aria-label={`Edit ${c.name}`} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setForm(c)}><Pencil size={16} /></button>
                  {can(user?.role, "customers.delete") && <button aria-label={`Delete ${c.name}`} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setDel(c)}><Trash2 size={16} /></button>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {form && <CustomerForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
      {del && <Confirm title="Delete customer" danger label="Delete" busy={remove.isPending} onClose={() => setDel(null)} onConfirm={() => { qc.setQueryData<CustomerRow[]>(["customers"], (l) => l?.filter((c) => c.id !== del.id)); remove.mutate(del.id); setDel(null); }}
        body={`Delete ${del.name}? Customers with invoices can't be deleted. This can't be undone.`} />}
    </div>
  );
}
