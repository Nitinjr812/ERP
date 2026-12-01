import { useState } from "react";
import { Building2, Pencil, Plus } from "lucide-react";
import { api } from "../api";
import type { Branch } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { Badge } from "../components/ui";
import { btnG, btnP, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";

function BranchForm({ initial, onClose }: { initial?: Branch; onClose: () => void }) {
  const { reloadBranches } = useAuth();
  const [name, setName] = useState(initial?.name ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const save = useAction(async () => {
    const v = { name, code, city: city || undefined, phone: phone || undefined, address: address || undefined };
    if (initial) await api.branches.update(initial.id, { ...v, active }); else await api.branches.create(v);
  }, { keys: [["activity"]], ok: initial ? "Branch updated" : "Branch created", done: () => { reloadBranches().finally(onClose); } });
  return (
    <Modal title={initial ? "Edit branch" : "Add branch"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
          <Field label="Branch name"><input className={inp} value={name} onChange={(e) => setName(e.target.value)} placeholder="Jaipur factory" /></Field>
          <Field label="Code"><input className={`${inp} uppercase`} value={code} maxLength={6} onChange={(e) => setCode(e.target.value)} placeholder="JPR" /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City"><input className={inp} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
          <Field label="Phone"><input className={inp} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        </div>
        <Field label="Address"><input className={inp} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
        {initial && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Branch is open (switching it off locks out everyone in this branch; their data is kept)</label>}
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}

export default function Branches() {
  const { user, branches, branchId, setBranch } = useAuth();
  const [form, setForm] = useState<Branch | "new" | null>(null);
  if (!can(user?.role, "branches.manage")) return <StateBox kind="empty" text="Only a Super Admin can manage branches." />;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold tracking-tight">Branches</h1><p className="text-sm text-muted">Each branch has its own customers, suppliers, designs, stock, bills, employees and users. A branch never sees another branch's data. Only you, as Super Admin, can switch between them.</p></div>
        <button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add branch</button>
      </header>
      <ul className="grid gap-3 md:grid-cols-2">
        {branches.map((b) => (
          <li key={b.id} className="glass rounded-2xl border p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2"><Building2 size={22} /></span>
                <div className="min-w-0"><p className="truncate font-semibold">{b.name}</p><p className="truncate text-xs text-muted">{[b.code, b.city, b.phone].filter(Boolean).join(" · ")}</p></div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1"><Badge tone={b.active ? "ok" : "bad"}>{b.active ? "Open" : "Switched off"}</Badge>{b.id === branchId && <Badge tone="muted">Working here</Badge>}</div>
            </div>
            {b.address && <p className="mt-3 text-sm text-muted">{b.address}</p>}
            <div className="mt-4 flex gap-2">
              <button className={btnG} disabled={b.id === branchId || !b.active} onClick={() => setBranch(b.id)}>Open this branch</button>
              <button className={btnG} onClick={() => setForm(b)} aria-label={`Edit ${b.name}`}><Pencil size={15} />Edit</button>
            </div>
          </li>
        ))}
      </ul>
      {form && <BranchForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
    </div>
  );
}
