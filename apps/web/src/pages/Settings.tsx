import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Moon, Plus, Sun, Trash2, X } from "lucide-react";
import { api } from "../api";
import type { Settings as S, Tax } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { useTheme } from "../theme/ThemeProvider";
import { Panel, Skeleton } from "../components/ui";
import { bad, btnG, btnP, Field, inp, StateBox } from "../components/ui/kit";
import { useAction, useToast } from "../components/ui/toast";

const KEYS = [["settings"], ["stock"], ["invoices"]];
const Save = ({ busy }: { busy: boolean }) => <div className="flex justify-end pt-2"><button className={btnP} disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>;
const Section = ({ title, children }: { title: string; children: ReactNode }) => <Panel title={title}><div className="space-y-4">{children}</div></Panel>;

function useSave() { return useAction((v: Partial<S>) => api.settings.save(v), { keys: KEYS, ok: "Settings saved" }); }

function Company({ s }: { s: S }) {
  const [c, setC] = useState(s.company);
  const save = useSave();
  return (
    <Section title="Company details (shown on invoices)">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ company: c }); }}>
        <Field label="Company name"><input className={inp} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Address"><input className={inp} value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} /></Field>
        <Field label="Phone"><input className={inp} value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
        <Save busy={save.isPending} />
      </form>
    </Section>
  );
}

function Taxes({ s }: { s: S }) {
  const [taxes, setTaxes] = useState<Tax[]>(s.taxes);
  const [err, setErr] = useState("");
  const save = useSave();
  const set = (i: number, p: Partial<Tax>) => setTaxes((t) => t.map((x, n) => (n === i ? { ...x, ...p } : x)));
  return (
    <Section title="Taxes">
      <p className="text-xs text-muted">Taxes are chosen per bill line. Changing a tax here does not change invoices that already exist.</p>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (taxes.some((t) => t.name.trim().length < 2 || !(t.rate >= 0 && t.rate <= 100))) return setErr("Every tax needs a name and a rate from 0 to 100."); setErr(""); save.mutate({ taxes }); }}>
        {taxes.map((t, i) => (
          <div key={t.id} className="grid grid-cols-[1fr_90px_auto_auto] items-center gap-2">
            <input className={inp} aria-label="Tax name" value={t.name} onChange={(e) => set(i, { name: e.target.value })} />
            <input className={inp} aria-label="Rate %" inputMode="decimal" value={String(t.rate)} onChange={(e) => set(i, { rate: Number(e.target.value) || 0 })} />
            <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={t.inclusive} onChange={(e) => set(i, { inclusive: e.target.checked })} />Incl.</label>
            <button type="button" aria-label={`Remove ${t.name}`} onClick={() => setTaxes((x) => x.filter((_, n) => n !== i))} className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface-2"><Trash2 size={16} /></button>
          </div>
        ))}
        <button type="button" className={btnG} onClick={() => setTaxes((t) => [...t, { id: `t${Math.random().toString(36).slice(2, 7)}`, name: "", rate: 0, inclusive: false }])}><Plus size={15} />Add tax</button>
        {err && <p role="alert" className="text-sm" style={bad}>{err}</p>}
        <Save busy={save.isPending} />
      </form>
    </Section>
  );
}

function Units({ s }: { s: S }) {
  const [units, setUnits] = useState(s.units);
  const [n, setN] = useState("");
  const save = useSave();
  return (
    <Section title="Units of measurement">
      <div className="flex flex-wrap gap-2">{units.map((u) => <span key={u} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-sm">{u}<button type="button" aria-label={`Remove ${u}`} onClick={() => setUnits((x) => x.filter((y) => y !== u))} className="text-muted"><X size={14} /></button></span>)}</div>
      <div className="flex gap-2"><input className={inp} placeholder="New unit" value={n} onChange={(e) => setN(e.target.value)} aria-label="New unit" /><button type="button" className={btnG} onClick={() => { const v = n.trim(); if (v && !units.some((u) => u.toLowerCase() === v.toLowerCase())) setUnits([...units, v]); setN(""); }}>Add</button></div>
      <div className="flex justify-end"><button className={btnP} disabled={save.isPending} onClick={() => save.mutate({ units })}>Save units</button></div>
    </Section>
  );
}

function StockBilling({ s }: { s: S }) {
  const [low, setLow] = useState(String(s.lowStockDefault));
  const [neg, setNeg] = useState(s.allowNegativeOverride);
  const [inv, setInv] = useState(s.invoice);
  const save = useSave();
  const preview = `${inv.prefix}-${inv.includeYear ? `${new Date().getFullYear()}-` : ""}${"1".padStart(inv.digits, "0")}`;
  return (
    <Section title="Stock and billing rules">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ lowStockDefault: Number(low) || 0, allowNegativeOverride: neg, invoice: { ...inv, digits: Number(inv.digits) } }); }}>
        <Field label="Default low-stock level for new items"><input className={inp} inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value)} /></Field>
        <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={neg} onChange={(e) => setNeg(e.target.checked)} /><span>Allow authorized negative-stock override<span className="block text-xs text-muted">Who may use it is set in Users, then Roles and permissions. A reason is always required.</span></span></label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Invoice prefix"><input className={inp} value={inv.prefix} onChange={(e) => setInv({ ...inv, prefix: e.target.value })} /></Field>
          <Field label="Number digits"><input className={inp} inputMode="numeric" value={String(inv.digits)} onChange={(e) => setInv({ ...inv, digits: Number(e.target.value) || 0 })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inv.includeYear} onChange={(e) => setInv({ ...inv, includeYear: e.target.checked })} />Include the year in invoice numbers</label>
        <p className="text-xs text-muted">Next invoice format: <b className="text-fg">{preview}</b></p>
        <Save busy={save.isPending} />
      </form>
    </Section>
  );
}

const KINDS = [["supplier", "Supplier entries (You gave / You got)"], ["cashbook", "Cash book (typed entries)"], ["attendance", "Attendance"], ["activity", "Activity log"], ["design", "Design Book (all designs)"]];

function DeleteData() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [what, setWhat] = useState("supplier");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [found, setFound] = useState<number | null>(null);
  const [word, setWord] = useState("");
  const run = useMutation({
    mutationFn: (dryRun: boolean) => api.entries.cleanup({ what, from, to, dryRun }),
    onSuccess: (r, dryRun) => {
      if (dryRun) return setFound(r.count);
      setFound(null); setWord(""); toast(`${r.count} records deleted`); void qc.invalidateQueries();
    },
    onError: (e) => toast(e instanceof Error ? e.message : "Could not delete.", "bad"),
  });
  const reset = () => { setFound(null); setWord(""); };
  return (
    <Section title="Delete old data">
      <p className="text-xs text-muted">Only for the current branch. This cannot be undone, so take a backup first. Bills, purchases and stock are not deleted here.</p>
      <Field label="What to delete"><select className={inp} value={what} onChange={(e) => { setWhat(e.target.value); reset(); }}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {what === "design" && <p className="text-xs text-muted">Designs made between these dates are deleted, finished and unfinished. Supplier balances and stock stay as they are.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="From"><input className={inp} type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} /></Field>
        <Field label="To"><input className={inp} type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} /></Field>
      </div>
      <button type="button" className={btnG} disabled={!from || !to || run.isPending} onClick={() => run.mutate(true)}>Check how many</button>
      {found !== null && (found === 0 ? <p className="text-sm text-muted">Nothing found in these dates.</p> : (
        <div className="space-y-3">
          <p className="text-sm" style={bad}>{found} records will be deleted. Type DELETE to confirm.</p>
          <input className={inp} value={word} onChange={(e) => setWord(e.target.value)} aria-label="Type DELETE" />
          <button type="button" className={btnP} disabled={word !== "DELETE" || run.isPending} onClick={() => run.mutate(false)}>Delete {found} records</button>
        </div>
      ))}
    </Section>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const { theme, toggle } = useTheme();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });
  if (!can(user?.role, "settings.manage")) return <StateBox kind="empty" text="You don't have access to settings." />;
  return (
    <div className="space-y-5">
      <header><h1 className="text-3xl font-semibold tracking-tight">Settings</h1><p className="text-sm text-muted">Company, taxes, units and billing rules</p></header>
      {isLoading && <Skeleton className="h-64" />}
      {isError && <StateBox kind="error" text="Settings could not be loaded." onRetry={refetch} />}
      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Company s={data} /><Taxes s={data} /><Units s={data} /><StockBilling s={data} />
          {user?.role === "Super Admin" && <DeleteData />}
          <Section title="Appearance">
            <button className={btnG} onClick={toggle}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}{theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}</button>
            <p className="text-xs text-muted">Your theme choice is saved on this device.</p>
          </Section>
        </div>
      )}
    </div>
  );
}
