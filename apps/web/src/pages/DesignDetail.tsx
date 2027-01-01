import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ImagePlus, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import MultiPhoto from "../components/MultiPhoto";
import { api } from "../api";
import type { ProductionStage, StageInput, WorkStatus } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { readImage } from "../lib/files";
import { currentStage, isReadyForStock, progress } from "../lib/design";
import { dateTime, inputDate, money, num, shortDate } from "../lib/format";
import { Badge, Panel, Row, Skeleton } from "../components/ui";
import { area, btnG, btnP, Confirm, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction, useToast } from "../components/ui/toast";
import { DesignForm } from "./DesignBook";

const KEYS = [["design"], ["designs"], ["suppliers"], ["supplier"], ["stock"], ["movements"], ["stock-statement"]];
const tone = (s: WorkStatus) => (s === "On Hold" ? "bad" : s === "In Progress" ? "warn" : s === "Completed" ? "ok" : "muted");

function StageForm({ designId, stage, onClose }: { designId: string; stage: ProductionStage; onClose: () => void }) {
  const sup = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
  const [status, setStatus] = useState<StageInput["status"]>(stage.status === "Completed" ? "In Progress" : stage.status);
  const [required, setRequired] = useState(stage.required);
  const [supplierId, setSupplier] = useState(stage.supplierId ?? "");
  const [qty, setQty] = useState(stage.qty ? String(stage.qty) : "");
  const [rate, setRate] = useState(stage.rate !== undefined ? String(stage.rate) : "");
  const [start, setStart] = useState(inputDate(stage.startDate));
  const [notes, setNotes] = useState(stage.notes ?? "");
  const [photos, setPhotos] = useState<string[]>(stage.photos ?? []);
  const [mats, setMats] = useState<{ itemId: string; qty: string }[]>((stage.materials ?? []).map((m) => ({ itemId: m.itemId, qty: String(m.qty) })));
  const stockQ = useQuery({ queryKey: ["stock"], queryFn: api.stock.list });
  const [err, setErr] = useState("");
  const [cancel, setCancel] = useState(false);
  const done = stage.status === "Completed";
  const total = Number(qty) > 0 && Number(rate) > 0 ? Number(qty) * Number(rate) : 0;

  const save = useAction((v: StageInput) => api.designs.saveStage(designId, stage.id, v), { keys: KEYS, ok: "Stage saved", done: onClose });
  const reverse = useAction(() => api.designs.cancelWork(designId, stage.id), { keys: KEYS, ok: "Work cancelled and supplier entry reversed", done: onClose });

  const submit = () => {
    if (supplierId && !(Number(qty) > 0)) return setErr("Enter the work quantity for this supplier.");
    if (rate && !(Number(rate) >= 0)) return setErr("Enter a valid rate.");
    const used = mats.filter((m) => m.itemId || m.qty);
    if (used.some((m) => !m.itemId || !(Number(m.qty) > 0))) return setErr("For every stock item used, choose the item and enter the quantity.");
    setErr("");
    save.mutate({ status: status as StageInput["status"], required, supplierId: supplierId || undefined, qty: qty ? Number(qty) : undefined, rate: rate ? Number(rate) : undefined, startDate: start || undefined, notes: notes || undefined, photos, materials: used.map((m) => ({ itemId: m.itemId, qty: Number(m.qty) })) });
  };

  return (
    <Modal hidden={save.isPending} title={`Update ${stage.name}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">
            {done ? <p className="flex h-11 items-center"><Badge tone="ok">Completed {shortDate(stage.completedDate!)}</Badge></p> : (
              <select className={inp} value={status} onChange={(e) => setStatus(e.target.value as StageInput["status"])}>
                <option>Pending</option><option>In Progress</option><option>On Hold</option>
              </select>
            )}
          </Field>
          <Field label="Start date"><input className={inp} type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        </div>
        <Field label="Supplier">
          <select className={inp} value={supplierId} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">No supplier</option>
            {(sup.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.category})</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Quantity"><input className={inp} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label="Rate (₹)"><input className={inp} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label="Total"><p className="flex h-11 items-center text-sm font-semibold tabular-nums" style={{ color: total ? "var(--bad)" : undefined }}>{money(total)}</p></Field>
        </div>
        <p className="text-xs text-muted">Saving a rate records the work charge in the supplier ledger. It does not mark the supplier as paid or the stage as completed.</p>
        <div className="space-y-2 rounded-xl border border-border p-4">
          <p className="text-sm font-medium">Stock used in this stage <span className="font-normal text-muted">(grey fabric, lace ...)</span></p>
          {mats.map((m, i) => {
            const it = (stockQ.data ?? []).find((x) => x.id === m.itemId);
            return (
              <div key={i} className="grid grid-cols-[1fr_6.5rem_auto] items-center gap-2">
                <select className={inp} aria-label={`Stock item ${i + 1}`} value={m.itemId} onChange={(e) => setMats((ms) => ms.map((x, j) => (j === i ? { ...x, itemId: e.target.value } : x)))}>
                  <option value="">Choose item…</option>
                  {[...(stockQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.id}>{x.name} · {x.qty} {x.unit} in stock</option>)}
                </select>
                <input className={inp} inputMode="decimal" aria-label={`Quantity used ${i + 1}`} placeholder={it ? it.unit : "Qty"} value={m.qty} onChange={(e) => setMats((ms) => ms.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
                <button type="button" aria-label={`Remove stock item ${i + 1}`} className="grid h-11 w-11 place-items-center rounded-md text-muted hover:bg-surface-2" onClick={() => setMats((ms) => ms.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
              </div>
            );
          })}
          <button type="button" className={btnG} onClick={() => setMats((ms) => [...ms, { itemId: "", qty: "" }])}><Plus size={15} />Add stock item</button>
          <p className="text-xs text-muted">This much is taken out of stock when you save. If you change it later, stock follows, and if you remove it the stock comes back.</p>
        </div>
        <Field label="Notes"><textarea className={area} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div>
          <p className="mb-1.5 text-sm font-medium">Photos <span className="font-normal text-muted">(up to 3)</span></p>
          <MultiPhoto value={photos} onChange={setPhotos} max={3} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />This stage is needed for this design</label>
        {err && <p role="alert" className="text-sm" style={{ color: "var(--bad)" }}>{err}</p>}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          {!done && (stage.supplierId || stage.status !== "Pending") ? <button className={btnG} onClick={() => setCancel(true)}>Cancel work</button> : <span />}
          <div className="flex gap-2"><button className={btnG} onClick={onClose}>Close</button><button className={btnP} disabled={save.isPending} onClick={submit}>{save.isPending ? "Saving…" : "Save stage"}</button></div>
        </div>
      </div>
      {cancel && <Confirm title="Cancel work on this stage" danger label="Cancel work" busy={reverse.isPending} onClose={() => setCancel(false)} onConfirm={() => reverse.mutate(undefined)}
        body="The stage returns to Pending and its supplier charge is reversed in the ledger. The history is kept." />}
    </Modal>
  );
}

export default function DesignDetail() {
  const { id = "" } = useParams();
  const { data: d, isLoading, isError, refetch } = useQuery({ queryKey: ["design", id], queryFn: () => api.designs.get(id) });
  const sup = useQuery({ queryKey: ["suppliers"], queryFn: api.suppliers.list });
  const { user } = useAuth();
  const { toast } = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [edit, setEdit] = useState(false);
  const [stage, setStage] = useState<ProductionStage | null>(null);
  const [confirm, setConfirm] = useState<ProductionStage | null>(null);
  const [custom, setCustom] = useState(false);
  const [cname, setCname] = useState("");
  const [fin, setFin] = useState(false);
  const [fqty, setFqty] = useState("");
  const [delStage, setDelStage] = useState<ProductionStage | null>(null);
  const [delDesign, setDelDesign] = useState(false);
  const nav = useNavigate();
  const qc = useQueryClient();

  const complete = useAction((sid: string) => api.designs.confirmStage(id, sid), { keys: KEYS, ok: "Stage marked completed", done: () => setConfirm(null) });
  const addStage = useAction((n: string) => api.designs.addCustomStage(id, n), { keys: KEYS, ok: "Custom stage added", done: () => { setCustom(false); setCname(""); } });
  const finalize = useAction((q: number) => api.designs.finalize(id, q), { keys: [...KEYS, ["stock"]], ok: "Final stock confirmed. Design moved to Achieved.", done: () => setFin(false) });
  const photo = useAction((p: string) => api.designs.addPhoto(id, p), { keys: KEYS, ok: "Photo added" });
  const removeStage = useAction((sid: string) => api.designs.removeStage(id, sid), { keys: KEYS, ok: "Stage deleted", done: () => setDelStage(null) });
  const removeDesign = useAction(() => api.designs.remove(id), { keys: KEYS, ok: "Design deleted", done: () => { qc.setQueryData<{ id: string }[]>(["designs"], (list) => list?.filter((x) => x.id !== id)); nav("/designs"); } });

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !d) return <StateBox kind="error" text="This design could not be loaded." onRetry={refetch} />;

  const editable = d.status === "in_process" && can(user?.role, "designs.edit");
  const canDelete = d.status === "in_process" && can(user?.role, "designs.delete");
  const totalCost = d.stages.reduce((s, x) => s + (x.amount ?? 0), 0);
  const cur = currentStage(d);
  const p = progress(d);
  const ready = isReadyForStock(d);
  const supName = (sid?: string) => sup.data?.find((s) => s.id === sid)?.name;

  return (
    <div className="space-y-5">
      <Link to="/designs" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft size={16} />Design Book</Link>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 basis-full sm:basis-auto">
          <p className="text-sm text-muted">{d.no}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{d.name}</h1>
          <p className="mt-1 text-sm text-muted">{num(d.qty)} units planned · created {shortDate(d.createdAt)}{d.status === "achieved" && ` · achieved ${shortDate(d.achievedAt!)} · ${num(d.finalQty ?? 0)} units in stock`}</p>
          {d.description && <p className="mt-2 max-w-prose text-sm">{d.description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={d.status === "achieved" ? "ok" : "warn"}>{d.status === "achieved" ? "Achieved" : "In process"}</Badge>
          {editable && <button className={btnG} onClick={() => setEdit(true)} aria-label="Edit design"><Pencil size={15} /></button>}
          {canDelete && <button className={btnG} style={{ color: "var(--bad)" }} onClick={() => setDelDesign(true)}><Trash2 size={15} />Delete design</button>}
        </div>
      </header>

      <div className="flex gap-3 overflow-x-auto pb-1">
        {d.photos.map((src, i) => <img key={i} loading="lazy" decoding="async" src={src} alt={`${d.name} photo ${i + 1}`} className="h-28 w-28 shrink-0 rounded-xl border border-border object-cover" />)}
        {editable && (
          <>
            <button onClick={() => file.current?.click()} className="glass grid h-28 w-28 shrink-0 place-items-center rounded-xl border border-dashed text-muted" aria-label="Add photo"><ImagePlus size={22} /></button>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
              try { photo.mutate(await readImage(f)); } catch (err) { toast(err instanceof Error ? err.message : "Upload failed.", "bad"); }
            }} />
          </>
        )}
        {!d.photos.length && !editable && <p className="text-sm text-muted">No photos added.</p>}
      </div>

      <section className="glass rounded-2xl border p-5" aria-label="Production progress">
        <div className="mb-4 flex items-baseline justify-between"><h2 className="text-[15px] font-semibold">Production progress</h2><span className="text-xs text-muted">{p.done} of {p.total} required stages done</span></div>
        <ol className="flex overflow-x-auto pb-2">
          {d.stages.map((s, i) => {
            const isCur = d.status === "in_process" && cur.id === s.id;
            const doneS = s.status === "Completed";
            return (
              <li key={s.id} className="flex min-w-[88px] flex-1 flex-col items-center gap-2 text-center" aria-current={isCur ? "step" : undefined}>
                <div className="flex w-full items-center">
                  <span className="h-0.5 flex-1" style={{ background: i === 0 ? "transparent" : doneS || isCur ? "var(--accent)" : "var(--border)" }} />
                  <span className={`grid h-8 w-8 place-items-center rounded-full border-2 ${s.required ? "" : "border-dashed"}`}
                    style={{ borderColor: isCur ? (s.status === "On Hold" ? "var(--bad)" : "var(--accent)") : doneS ? "var(--accent)" : "var(--border)", background: doneS ? "var(--accent)" : "transparent", color: doneS ? "var(--accent-fg)" : "var(--muted)" }}>
                    {doneS ? <Check size={16} /> : !s.required ? <Minus size={14} /> : isCur ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.status === "On Hold" ? "var(--bad)" : "var(--accent)" }} /> : null}
                  </span>
                  <span className="h-0.5 flex-1" style={{ background: i === d.stages.length - 1 ? "transparent" : doneS ? "var(--accent)" : "var(--border)" }} />
                </div>
                <span className={`text-[11px] leading-tight ${isCur ? "font-semibold" : "text-muted"}`}>{s.name}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {ready && (
        <section className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-accent p-5">
          <div><p className="font-semibold">Ready for final stock entry</p><p className="text-sm text-muted">All required stages are completed. Confirm the finished quantity to add it to stock. The design photo, notes and the cost per piece go with it.</p></div>
          {can(user?.role, "designs.finalize") ? <button className={btnP} onClick={() => { setFqty(String(d.qty)); setFin(true); }}>Confirm final stock</button> : <Badge tone="muted">Needs Manager or Stock Manager</Badge>}
        </section>
      )}

      <section className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5" aria-label="Cost">
        <div><p className="text-xs text-muted">Spent on this design so far</p><p className="text-2xl font-semibold tabular-nums" style={{ color: totalCost ? "var(--bad)" : undefined }}>{money(totalCost)}</p></div>
        {d.qty > 0 && totalCost > 0 && <div className="text-right"><p className="text-xs text-muted">Per piece ({num(d.qty)} planned)</p><p className="text-lg font-semibold tabular-nums">{money(Math.round((totalCost / d.qty) * 100) / 100)}</p></div>}
      </section>

      <Panel title="Stages">
        <ul>
          {d.stages.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-center justify-between gap-3 border-t border-border py-3.5 first:border-t-0 ${s.required ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium">{s.name}{s.custom && <Badge tone="muted">Custom</Badge>}{!s.required && <Badge tone="muted">Not needed</Badge>}</p>
                <p className="text-xs text-muted">
                  {s.final ? (s.status === "Completed" ? `Stock confirmed ${shortDate(s.completedDate!)}` : "Completed through final stock entry")
                    : [supName(s.supplierId), s.qty && s.rate ? `${num(s.qty)} × ₹${s.rate} = ${money(s.amount ?? 0)}` : null, s.startDate ? `Started ${shortDate(s.startDate)}` : null, s.completedDate ? `Completed ${shortDate(s.completedDate)}` : null].filter(Boolean).join(" · ") || "No supplier or charges yet"}
                </p>
                {s.notes && <p className="mt-0.5 text-xs">{s.notes}</p>}
                {!!s.materials?.length && <p className="mt-0.5 text-xs text-muted">Stock used: {s.materials.map((m) => `${m.name} ${num(m.qty)} ${m.unit}`).join(", ")}</p>}
                {!!s.photos?.length && <div className="mt-1.5 flex gap-1.5">{s.photos.map((src, i) => <img key={i} loading="lazy" decoding="async" src={src} alt={`${s.name} photo ${i + 1}`} className="h-12 w-12 rounded-md border border-border object-cover" />)}</div>}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!!s.amount && <span className="text-sm font-semibold tabular-nums" style={{ color: "var(--bad)" }} title="Cost of this stage">{money(s.amount)}</span>}
                <Badge tone={tone(s.status)}>{s.status}</Badge>
                {editable && !s.final && <button className={btnG} onClick={() => setStage(s)}>Update</button>}
                {canDelete && !s.final && <button className={btnG} style={{ color: "var(--bad)" }} onClick={() => setDelStage(s)} aria-label={`Delete ${s.name}`}><Trash2 size={15} />Delete</button>}
                {editable && !s.final && s.required && s.status !== "Completed" && cur.id === s.id && <button className={btnP} onClick={() => setConfirm(s)}>Mark complete</button>}
              </div>
            </li>
          ))}
        </ul>
        {editable && <button className={`${btnG} mt-3`} onClick={() => setCustom(true)}><Plus size={15} />Add custom stage</button>}
      </Panel>

      <Panel title="Work history">
        <ul>{d.history.map((h) => <Row key={h.id} title={h.text} sub={h.by} right={<span className="text-xs text-muted">{dateTime(h.at)}</span>} />)}</ul>
      </Panel>

      {edit && <DesignForm initial={d} onClose={() => setEdit(false)} />}
      {stage && <StageForm designId={d.id} stage={stage} onClose={() => setStage(null)} />}
      {delStage && <Confirm title={`Delete stage "${delStage.name}"?`} danger label="Delete stage" busy={removeStage.isPending} onClose={() => setDelStage(null)} onConfirm={() => removeStage.mutate(delStage.id)}
        body={<>This design will not have this stage any more.{delStage.amount ? <> The supplier cost of <b>{money(delStage.amount)}</b> is taken off the supplier's account (the history stays).</> : null}{delStage.materials?.length ? <> The stock it used ({delStage.materials.map((m) => `${m.name} ${num(m.qty)} ${m.unit}`).join(", ")}) goes back into stock.</> : null}</>} />}
      {delDesign && <Confirm title={`Delete design ${d.no}?`} danger label="Delete design" busy={removeDesign.isPending} onClose={() => setDelDesign(false)} onConfirm={() => removeDesign.mutate(undefined)}
        body={<>This removes <b>{d.name}</b> completely. Everything the suppliers were charged for it ({money(totalCost)}) is taken off their accounts (the history stays) and all stock its stages used goes back into stock.</>} />}
      {confirm && <Confirm title={`Mark ${confirm.name} complete`} label="Mark complete" busy={complete.isPending} onClose={() => setConfirm(null)} onConfirm={() => complete.mutate(confirm.id)}
        body="Confirm that this stage's work is finished. Completed stages move the design to the next stage." />}
      {custom && (
        <Modal title="Add custom stage" onClose={() => setCustom(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); addStage.mutate(cname); }}>
            <Field label="Stage name"><input className={inp} value={cname} onChange={(e) => setCname(e.target.value)} placeholder="e.g. Dyeing" /></Field>
            <p className="text-xs text-muted">The stage is added just before Stock and applies to this design only.</p>
            <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={() => setCustom(false)}>Cancel</button><button className={btnP} disabled={addStage.isPending}>Add stage</button></div>
          </form>
        </Modal>
      )}
      {fin && (
        <Modal title="Confirm final stock" onClose={() => setFin(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); finalize.mutate(Number(fqty)); }}>
            <Field label="Finished quantity (units)"><input className={inp} inputMode="numeric" value={fqty} onChange={(e) => setFqty(e.target.value)} /></Field>
            <p className="text-sm text-muted">This adds the quantity to stock under {d.no} and moves the design to Achieved. It can only be done once.</p>
            <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={() => setFin(false)}>Cancel</button><button className={btnP} disabled={finalize.isPending}>Add to stock</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
