import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Lock, Pencil, Plus } from "lucide-react";
import { api } from "../api";
import type { Role, UserRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can, PERM_LABELS, ROLES, setRules } from "../lib/permissions";
import { dateTime, inputDate } from "../lib/format";
import { Badge, Row, Skeleton } from "../components/ui";
import { btnG, btnP, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { SortSelect, sortBy } from "../components/ui/report";
import { useAction } from "../components/ui/toast";
import { ROW_CLICK, rowAction } from "../lib/rowLink";

function UserForm({ initial, onClose }: { initial?: UserRow; onClose: () => void }) {
  const { user: me, branches, branchId: workingBranch } = useAuth();
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [username, setUsername] = useState(initial?.username ?? "");
  const [branch, setBranch] = useState(initial?.branchId ?? workingBranch);
  const [role, setRole] = useState<Role>(initial?.role ?? "Staff");
  const [password, setPassword] = useState("");
  const [active, setActive] = useState(initial?.active ?? true);
  const save = useAction(async () => {
    const branchId = role === "Super Admin" ? undefined : branch;
    await (initial ? api.users.update(initial.id, { name, role, active, branchId, username }, me!.id) : api.users.create({ name, email: email || undefined, username: username || undefined, role, password, branchId }));
  }, { keys: [["users"]], ok: initial ? "User updated" : "User added", done: onClose });
  return (
    <Modal title={initial ? "Edit user" : "Add user"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <Field label="Full name"><input className={inp} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email (optional)"><input className={inp} type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!!initial} /></Field>
          <Field label="Username (optional)"><input className={inp} autoCapitalize="none" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ravi1" /></Field>
        </div>
        <p className="-mt-2 text-xs text-muted">They sign in with the email or the username, so give at least one.</p>
        <Field label="Role"><select className={inp} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        {role === "Super Admin"
          ? <p className="text-xs text-muted">A Super Admin works across all branches.</p>
          : <Field label="Branch"><select className={inp} value={branch} onChange={(e) => setBranch(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.active ? "" : " (switched off)"}</option>)}</select></Field>}
        {!initial && <Field label="Temporary password (min 8 characters)"><input className={inp} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        {initial && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Account is active</label>}
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}

function PasswordForm({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const save = useAction(() => api.users.setPassword(user.id, password), { keys: [["activity"]], ok: "Password changed", done: onClose });
  return (
    <Modal title={`New password for ${user.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <p className="text-sm text-muted">Use this when someone forgets their password. Tell them the new one in person; it is not sent anywhere.</p>
        <Field label="New password (8+ characters, a letter and a number)"><input className={inp} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Change password</button></div>
      </form>
    </Modal>
  );
}

function UsersTab() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["users"], queryFn: api.users.list });
  const [form, setForm] = useState<UserRow | "new" | null>(null);
  const [pw, setPw] = useState<UserRow | null>(null);
  const [sort, setSort] = useState("az");
  const rows = sortBy(data ?? [], sort, (u) => u.name, undefined, (u) => u.createdAt);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><SortSelect value={sort} onChange={setSort} modes={["az", "za", "new"]} /><button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add user</button></div>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <StateBox kind="error" text="Users could not be loaded." onRetry={refetch} />}
      {data && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((u) => (
            <li key={u.id} {...rowAction(() => setForm(u))} className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border px-5 py-3.5 first:border-t-0 ${ROW_CLICK}`}>
              <div className="min-w-0"><p className="truncate text-sm font-medium">{u.name}</p><p className="truncate text-xs text-muted">{[u.username && `@${u.username}`, u.email, u.role === "Super Admin" ? "All branches" : u.branchName].filter(Boolean).join(" · ")}</p></div>
              <div className="flex items-center gap-2"><Badge tone="muted">{u.role}</Badge><Badge tone={u.active ? "ok" : "bad"}>{u.active ? "Active" : "Deactivated"}</Badge>
                <button aria-label={`New password for ${u.name}`} title="Set a new password" className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setPw(u)}><KeyRound size={16} /></button>
                <button aria-label={`Edit ${u.name}`} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setForm(u)}><Pencil size={16} /></button></div>
            </li>
          ))}
        </ul>
      )}
      {form && <UserForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
      {pw && <PasswordForm user={pw} onClose={() => setPw(null)} />}
    </div>
  );
}

function RolesTab() {
  const rules = useQuery({ queryKey: ["access"], queryFn: api.access.get });
  const [draft, setDraft] = useState<Record<string, Role[]> | null>(null);
  const cur = draft ?? rules.data;
  const save = useAction((r: Record<string, Role[]>) => api.access.save(r), { keys: [["access"]], ok: "Permissions saved", done: (r) => { setRules(r); setDraft(null); } });
  if (rules.isLoading) return <Skeleton className="h-64" />;
  if (rules.isError || !cur) return <StateBox kind="error" text="Permissions could not be loaded." onRetry={rules.refetch} />;
  const toggle = (perm: string, role: Role) => setDraft({ ...cur, [perm]: cur[perm].includes(role) ? cur[perm].filter((r) => r !== role) : [...cur[perm], role] });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Super Admin always has full access. "Manage users and permissions" and "Create and edit branches" stay Super Admin only. The backend will enforce these same rules.</p>
      <div className="glass overflow-x-auto rounded-2xl border">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-border text-left text-xs text-muted"><th className="px-4 py-3 font-medium">Permission</th>{ROLES.map((r) => <th key={r} className="px-2 py-3 text-center font-medium">{r}</th>)}</tr></thead>
          <tbody>
            {Object.keys(PERM_LABELS).map((p) => (
              <tr key={p} className="border-t border-border">
                <td className="px-4 py-2.5">{PERM_LABELS[p]}</td>
                {ROLES.map((r) => {
                  const locked = r === "Super Admin" || p === "users.manage" || p === "branches.manage";
                  return <td key={r} className="px-2 py-2.5 text-center">{locked ? <Lock size={14} className="mx-auto text-muted" aria-label="Locked" /> : <input type="checkbox" aria-label={`${r}: ${PERM_LABELS[p]}`} checked={cur[p]?.includes(r)} onChange={() => toggle(p, r)} />}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end gap-2"><button className={btnG} disabled={!draft} onClick={() => setDraft(null)}>Discard</button><button className={btnP} disabled={!draft || save.isPending} onClick={() => save.mutate(draft!)}>Save permissions</button></div>
    </div>
  );
}

function ActivityTab() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["activity"], queryFn: api.activity.list });
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const all = data ?? [];
  const rows = all.filter((a) => (!who || a.user === who) && a.text.toLowerCase().includes(q.toLowerCase()) && (!from || inputDate(a.at) >= from) && (!to || inputDate(a.at) <= to));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <input className={inp} placeholder="Search activity" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activity" />
        <select className={inp} value={who} onChange={(e) => setWho(e.target.value)} aria-label="User"><option value="">All users</option>{[...new Set(all.map((a) => a.user))].map((u) => <option key={u}>{u}</option>)}</select>
        <input className={inp} type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input className={inp} type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
      </div>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <StateBox kind="error" text="Activity could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text="No activity matches." />}
      {rows.length > 0 && <ul className="glass rounded-2xl border px-5 py-2">{rows.map((a) => <Row key={a.id} title={a.text} sub={a.user} right={<span className="text-xs text-muted">{dateTime(a.at)}</span>} />)}</ul>}
    </div>
  );
}

export default function Users() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"users" | "roles" | "activity">("users");
  if (!can(user?.role, "users.manage")) return <StateBox kind="empty" text="Only a Super Admin can manage users." />;
  return (
    <div className="space-y-5">
      <header><h1 className="text-3xl font-semibold tracking-tight">User Management</h1><p className="text-sm text-muted">Accounts, permissions and the activity log</p></header>
      <div className="glass inline-flex rounded-xl border p-1" role="tablist">
        {([["users", "Users"], ["roles", "Roles and permissions"], ["activity", "Activity log"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-9 rounded-lg px-4 text-sm font-medium ${tab === k ? "bg-accent text-accent-fg" : "text-muted"}`}>{l}</button>)}
      </div>
      {tab === "users" && <UsersTab />}{tab === "roles" && <RolesTab />}{tab === "activity" && <ActivityTab />}
    </div>
  );
}
