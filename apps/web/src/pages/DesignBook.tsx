import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ImageOff, Plus, Search } from "lucide-react";
import { api } from "../api";
import type { DesignRecord } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { currentStage, progress } from "../lib/design";
import { inputDate, money, num, shortDate } from "../lib/format";
import { Badge, Skeleton } from "../components/ui";
import { area, btnG, btnP, Field, inp, Modal, PhotoInput, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { ReportButton, SortSelect, SummaryStrip, sortBy } from "../components/ui/report";
import { inr, type ReportTable } from "../lib/exportReport";

const schema = z.object({
  name: z.string().trim().min(2, "Enter a design name"),
  description: z.string().trim(),
  qty: z.string().regex(/^[1-9][0-9]*$/, "Enter the planned quantity as a whole number"),
});
type F = z.infer<typeof schema>;
const KEYS = [["designs"], ["design"], ["dashboard"]];

export function DesignForm({ initial, onClose }: { initial?: DesignRecord; onClose: () => void }) {
  const [photo, setPhoto] = useState<string>();
  const { register, handleSubmit, formState: { errors } } = useForm<F>({
    resolver: zodResolver(schema),
    defaultValues: { name: initial?.name ?? "", description: initial?.description ?? "", qty: initial ? String(initial.qty) : "" },
  });
  const save = useAction(async (v: F) => {
    const input = { name: v.name, description: v.description || undefined, qty: Number(v.qty), photo };
    await (initial ? api.designs.update(initial.id, input) : api.designs.create(input));
  }, { keys: KEYS, ok: initial ? "Design updated" : "Design created", done: onClose });
  return (
    <Modal hidden={save.isPending} title={initial ? "Edit design" : "Add new design"} onClose={onClose}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        {!initial && <PhotoInput value={photo} onChange={setPhoto} />}
        {!initial && <p className="text-xs text-muted">The design number is assigned automatically when you save.</p>}
        <Field label="Design name" error={errors.name?.message}><input className={inp} {...register("name")} /></Field>
        <Field label="Planned quantity" error={errors.qty?.message}><input className={inp} inputMode="numeric" {...register("qty")} /></Field>
        <Field label="Details"><textarea className={area} rows={3} {...register("description")} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save design"}</button></div>
      </form>
    </Modal>
  );
}

export default function DesignBook() {
  const suppliersQ = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list }); // what is still owed to suppliers, shown beside the work cost
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["designs"], queryFn: api.designs.list });
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [tab, setTab] = useState<"in_process" | "achieved">("in_process");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [add, setAdd] = useState(false);
  const [sort, setSort] = useState("az");
  const stage = sp.get("stage") ?? "";

  const all = data ?? [];
  const stageNames = [...new Set(all.flatMap((d) => d.stages.map((s) => s.name)))];
  const inProc = all.filter((d) => d.status === "in_process").length;
  const filtered = all.filter((d) => {
    if (d.status !== tab) return false;
    if (stage && currentStage(d).name !== stage) return false;
    if (q && !`${d.no} ${d.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    const day = inputDate(tab === "achieved" ? d.achievedAt : d.createdAt);
    return (!from || day >= from) && (!to || day <= to);
  });
  const cost = (d: DesignRecord) => d.stages.reduce((s, x) => s + (x.amount ?? 0), 0);
  const rows = sortBy(filtered, sort, (d) => d.name, cost, (d) => d.createdAt);
  const build = (): ReportTable => ({ title: `Design Book: ${tab === "achieved" ? "achieved" : "in process"} designs`, subtitle: `${rows.length} designs`, columns: ["Design", "Name", "Current stage", "Units", "Work cost", "Created"], rows: rows.map((d) => [d.no, d.name, currentStage(d).name, d.finalQty ?? d.qty, cost(d), inputDate(d.createdAt)]), moneyCols: [4], photos: rows.map((d) => d.photos?.[0]), summary: [["Work cost", inr(rows.reduce((s, d) => s + cost(d), 0))]] });

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-4">
        <div><h1 className="text-3xl font-semibold tracking-tight">Design Book</h1><p className="text-sm text-muted">{inProc} in process · {all.length - inProc} achieved</p></div>
        {can(user?.role, "designs.edit") && <button className={btnP} onClick={() => setAdd(true)}><Plus size={16} />Add design</button>}
      </header>
      <SummaryStrip reportsTo="/reports?tab=designs" items={[{ label: "In process", value: String(inProc), tone: "warn" }, { label: "Achieved", value: String(all.length - inProc), tone: "ok" }, { label: "You will give", value: money((suppliersQ.data ?? []).reduce((s, x) => s + Math.max(0, x.outstanding), 0)), tone: "bad" }, { label: "Work cost so far", value: money(all.reduce((s, d) => s + cost(d), 0)) }, { label: "Units in process", value: num(all.filter((d) => d.status === "in_process").reduce((s, d) => s + d.qty, 0)) }]} />
      <div className="flex flex-wrap items-center justify-between gap-3"><ReportButton build={build} /><SortSelect value={sort} onChange={setSort} modes={["az", "za", "high", "new"]} /></div>

      <div className="glass inline-flex rounded-xl border p-1" role="tablist">
        {([["in_process", "In process"], ["achieved", "Achieved"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-9 rounded-lg px-5 text-sm font-medium ${tab === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{l}</button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_220px_150px_150px]">
        <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" /><input className={`${inp} pl-9`} placeholder="Search by design number or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search designs" /></div>
        {tab === "in_process"
          ? <select className={inp} value={stage} onChange={(e) => (e.target.value ? setSp({ stage: e.target.value }) : setSp({}))} aria-label="Filter by current stage"><option value="">All stages</option>{stageNames.filter((n) => n !== "Stock").map((n) => <option key={n}>{n}</option>)}</select>
          : <div className="hidden md:block" />}
        <input className={inp} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input className={inp} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
      </div>

      {isLoading && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-52" />)}</div>}
      {isError && <StateBox kind="error" text="Designs could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text={tab === "achieved" ? "No achieved designs match." : "No in-process designs match."} />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((d) => {
          const p = progress(d);
          const cur = currentStage(d);
          return (
            <Link key={d.id} to={`/designs/${d.id}`} className="glass group overflow-hidden rounded-2xl border transition-colors hover:border-accent">
              <div className="grid h-36 place-items-center bg-surface-2">
                {d.photos[0] ? <img loading="lazy" decoding="async" src={d.photos[0]} alt="" className="h-full w-full object-cover" /> : <ImageOff size={26} className="text-muted" />}
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="text-xs text-muted">{d.no}</p><p className="truncate font-medium">{d.name}</p></div>
                  {d.status === "achieved" ? <Badge tone="ok">Achieved</Badge> : <Badge tone={cur.status === "On Hold" ? "bad" : "warn"}>{cur.name}</Badge>}
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(p.done / p.total) * 100}%` }} /></div>
                <p className="text-xs text-muted">
                  {d.status === "achieved" ? `Completed ${shortDate(d.achievedAt!)} · ${num(d.finalQty ?? d.qty)} units` : `${p.done} of ${p.total} stages · ${num(d.qty)} units · ${shortDate(d.createdAt)}`}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
      {add && <DesignForm onClose={() => setAdd(false)} />}
    </div>
  );
}
