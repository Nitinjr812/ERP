import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Lock, Search } from "lucide-react";
import { api } from "../api";
import type { CashEntry, PayMethod } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Badge, Skeleton } from "../components/ui";
import { btnG, btnP, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { ReportButton } from "../components/ui/report";
import { useAction } from "../components/ui/toast";
import { inr, type ReportTable } from "../lib/exportReport";
import { money, shortDate } from "../lib/format";
import { can } from "../lib/permissions";
import { ROW_CLICK, rowAction } from "../lib/rowLink";

const MODES: PayMethod[] = ["Cash", "UPI", "Bank", "Cheque"];
const IST = "Asia/Kolkata";
const dayStr = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(d);
const timeStr = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: IST });
const today = () => dayStr(new Date());
const monthStart = () => `${today().slice(0, 7)}-01`;

function EntryForm({ kind, initial, onClose }: { kind: "in" | "out"; initial?: CashEntry; onClose: () => void }) {
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(initial ? dayStr(new Date(initial.date)) : today());
  const [mode, setMode] = useState<PayMethod>((initial?.mode as PayMethod) ?? "Cash");
  const [party, setParty] = useState(initial?.party ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const save = useAction(async () => {
    const v = { type: kind, amount: Number(amount), date: new Date(`${date}T${new Date().toTimeString().slice(0, 8)}`).toISOString(), mode, party: party || undefined, note: note || undefined };
    await (initial ? api.cashbook.update(initial.id, v) : api.cashbook.add(v));
  }, { keys: [["cashbook"]], ok: initial ? "Entry updated" : kind === "in" ? "Cash in added" : "Cash out added", done: onClose });
  const del = useAction(() => api.cashbook.remove(initial!.id), { keys: [["cashbook"]], ok: "Entry deleted", done: onClose });
  return (
    <Modal hidden={save.isPending || del.isPending} title={`${initial ? "Edit" : "Add"} cash ${kind === "in" ? "in" : "out"}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <Field label="Amount"><input className={`${inp} text-lg font-semibold`} inputMode="decimal" autoFocus placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ color: kind === "in" ? "var(--ok)" : "var(--bad)" }} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date"><input className={inp} type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Paid by"><select className={inp} value={mode} onChange={(e) => setMode(e.target.value as PayMethod)}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></Field>
        </div>
        <Field label={kind === "in" ? "Received from (optional)" : "Paid to (optional)"}><input className={inp} value={party} onChange={(e) => setParty(e.target.value)} placeholder="Name" /></Field>
        <Field label="Note (optional)"><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Rent, tea, travel ..." /></Field>
        <div className="flex items-center justify-between gap-2">
          {initial ? <button type="button" className={btnG} style={{ color: "var(--bad)" }} disabled={del.isPending} onClick={() => { if (confirm("Delete this entry?")) del.mutate(undefined); }}>Delete</button> : <span />}
          <div className="flex gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
        </div>
      </form>
    </Modal>
  );
}

export default function Cashbook() {
  const { user } = useAuth();
  const nav = useNavigate();
  const allowed = can(user?.role, "cashbook.view"), manage = can(user?.role, "cashbook.manage");
  const [preset, setPreset] = useState<"today" | "month" | "custom">("today");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [show, setShow] = useState<"all" | "in" | "out">("all");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<{ kind: "in" | "out"; entry?: CashEntry } | null>(null);
  const setRange = (p: typeof preset) => { setPreset(p); if (p === "today") { setFrom(today()); setTo(today()); } if (p === "month") { setFrom(monthStart()); setTo(today()); } };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["cashbook", from, to], queryFn: () => api.cashbook.range(from, to), enabled: allowed && from <= to });
  const rows = useMemo(() => (data?.entries ?? []).filter((e) => (show === "all" || e.type === show) && `${e.party ?? ""} ${e.note ?? ""} ${e.mode}`.toLowerCase().includes(q.toLowerCase())), [data, show, q]);
  if (!allowed) return <StateBox kind="empty" text="You don't have access to the cash book." />;

  const build = (): ReportTable => ({
    title: "Cash book", subtitle: `${from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`}${q ? ` · Search: ${q}` : ""}`,
    columns: ["Date", "Details", "Paid by", "Cash in", "Cash out", "Balance"],
    rows: rows.map((e) => [shortDate(e.date), [e.party, e.note].filter(Boolean).join(" · ") || "-", e.mode, e.type === "in" ? e.amount : "", e.type === "out" ? e.amount : "", e.balance]),
    moneyCols: [3, 4, 5],
    summary: [["Opening balance", inr(data?.opening ?? 0)], ["Total cash in", inr(data?.totalIn ?? 0)], ["Total cash out", inr(data?.totalOut ?? 0)], ["Closing balance", inr(data?.closing ?? 0)]],
  });
  // entries grouped by day, newest day first, like a khata book
  const groups = [...rows.reduce((m, e) => { const k = dayStr(new Date(e.date)); (m.get(k) ?? m.set(k, []).get(k)!).push(e); return m; }, new Map<string, CashEntry[]>())].sort((a, b) => b[0].localeCompare(a[0]));
  const open = (e: CashEntry) => { if (!e.locked) { if (manage) setForm({ kind: e.type, entry: e }); } else if (e.partyId) nav(e.partyType === "supplier" ? `/suppliers/${e.partyId}` : `/customers/${e.partyId}`); };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold tracking-tight">Cashbook</h1><p className="text-sm text-muted">All money in and out. Payments on bills and to suppliers appear here by themselves.</p></div>
        {data && <ReportButton build={build} />}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="glass inline-flex rounded-xl border p-1" role="tablist" aria-label="Period">
          {([["today", "Today"], ["month", "This month"], ["custom", "Pick dates"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={preset === k} onClick={() => setRange(k)} className={`h-9 rounded-lg px-4 text-sm font-medium ${preset === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{l}</button>)}
        </div>
        {preset === "custom" && <><input className={`${inp} w-auto`} type="date" max={to} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From" /><span className="text-sm text-muted">to</span><input className={`${inp} w-auto`} type="date" min={from} max={today()} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label="To" /></>}
      </div>

      {isLoading && <Skeleton className="h-40" />}
      {isError && <StateBox kind="error" text="The cash book could not be loaded." onRetry={refetch} />}
      {data && (
        <>
          <section className="glass rounded-2xl border p-5" aria-label="Balance">
            <div className="flex items-center justify-between text-sm text-muted"><span>Opening balance</span><span className="tabular-nums">{money(data.opening)}</span></div>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div><p className="text-xs text-muted">Cash in</p><p className="text-xl font-semibold tabular-nums" style={{ color: "var(--ok)" }}>{money(data.totalIn)}</p></div>
              <div><p className="text-xs text-muted">Cash out</p><p className="text-xl font-semibold tabular-nums" style={{ color: "var(--bad)" }}>{money(data.totalOut)}</p></div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-border pt-3"><span className="text-sm font-medium">Closing balance</span><span className="text-2xl font-semibold tabular-nums" style={data.closing < 0 ? { color: "var(--bad)" } : undefined}>{money(data.closing)}</span></div>
          </section>

          {manage && (
            <div className="grid grid-cols-2 gap-3">
              <button className="flex h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold text-white" style={{ background: "var(--ok)" }} onClick={() => setForm({ kind: "in" })}><ArrowDownLeft size={20} />Cash In</button>
              <button className="flex h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold text-white" style={{ background: "var(--bad)" }} onClick={() => setForm({ kind: "out" })}><ArrowUpRight size={20} />Cash Out</button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-muted" /><input className={`${inp} pl-9`} placeholder="Search name or note" aria-label="Search cash book" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="glass inline-flex rounded-xl border p-1" role="tablist" aria-label="Show">{([["all", "All"], ["in", "Cash in"], ["out", "Cash out"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={show === k} onClick={() => setShow(k)} className={`h-9 rounded-lg px-3 text-sm font-medium ${show === k ? "bg-surface-2 text-fg" : "text-muted"}`}>{l}</button>)}</div>
          </div>

          {rows.length === 0 ? <StateBox kind="empty" text={data.entries.length ? "No entry matches." : "Nothing recorded for this period yet."} /> : groups.map(([day, list]) => (
            <section key={day} className="space-y-2">
              <h2 className="px-1 text-sm font-medium text-muted">{shortDate(day)}</h2>
              <ul className="glass overflow-hidden rounded-2xl border">
                {[...list].reverse().map((e) => (
                  <li key={e.id} {...rowAction(() => open(e))} className={`flex items-center gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--surface-2)", color: e.type === "in" ? "var(--ok)" : "var(--bad)" }}>{e.type === "in" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{e.party || e.note || (e.type === "in" ? "Cash in" : "Cash out")}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">{e.party && e.note ? <span className="truncate">{e.note}</span> : null}<Badge tone="muted">{e.mode}</Badge><span>{timeStr(e.date)}</span>{e.locked && <span className="inline-flex items-center gap-1"><Lock size={11} />from a payment</span>}</p>
                    </div>
                    <div className="text-right"><p className="text-sm font-semibold tabular-nums" style={{ color: e.type === "in" ? "var(--ok)" : "var(--bad)" }}>{e.type === "in" ? "+" : "−"}{money(e.amount)}</p><p className="text-xs text-muted tabular-nums">Bal {money(e.balance)}</p></div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {form && <EntryForm kind={form.kind} initial={form.entry} onClose={() => setForm(null)} />}
    </div>
  );
}
