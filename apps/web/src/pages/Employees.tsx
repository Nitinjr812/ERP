import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus } from "lucide-react";
import { api } from "../api";
import type { EmployeeRow } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { can, ROLES } from "../lib/permissions";
import { inputDate } from "../lib/format";
import { Badge, Skeleton } from "../components/ui";
import { area, btnG, btnP, Field, inp, Modal, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";
import { ROW_CLICK, rowAction } from "../lib/rowLink";

function EmployeeForm({ initial, onClose }: { initial?: EmployeeRow; onClose: () => void }) {
  const { user } = useAuth();
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [designation, setDesignation] = useState(initial?.designation ?? "");
  const [joinDate, setJoinDate] = useState(inputDate(initial?.joinDate));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const [withLogin, setWithLogin] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("Staff");
  const save = useAction(async () => {
    const base = { name, phone: phone || undefined, designation: designation || undefined, joinDate: joinDate || undefined, notes: notes || undefined };
    await (initial ? api.employees.update(initial.id, { ...base, active }) : api.employees.create({ ...base, login: withLogin ? { username, password, role: user?.role === "Super Admin" ? role : undefined } : undefined }));
  }, { keys: [["employees"], ["att-day"], ["activity"]], ok: initial ? "Employee updated" : "Employee added", done: onClose });
  return (
    <Modal title={initial ? "Edit employee" : "Add employee"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        <Field label="Full name"><input className={inp} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone"><input className={inp} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Work / designation"><input className={inp} value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Cutting master" /></Field>
        </div>
        <Field label="Joining date"><input className={inp} type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} /></Field>
        <Field label="Notes"><textarea className={area} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {initial
          ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Currently working here (turning this off also stops their login)</label>
          : (
            <div className="space-y-3 rounded-xl border border-border p-4">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={withLogin} onChange={(e) => setWithLogin(e.target.checked)} />Let this employee sign in</label>
              {withLogin && (
                <>
                  <p className="text-xs text-muted">They sign in on the normal login page with this username and password, then can check in and out and see their own attendance. No email is needed.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Username"><input className={inp} autoCapitalize="none" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ravi1 or their phone number" /></Field>
                    <Field label="Password (8+ characters, a letter and a number)"><input className={inp} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
                  </div>
                  {user?.role === "Super Admin" && <Field label="Role"><select className={inp} value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.filter((r) => r !== "Super Admin").map((r) => <option key={r}>{r}</option>)}</select></Field>}
                </>
              )}
            </div>
          )}
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  );
}

function LoginForm({ emp, onClose }: { emp: EmployeeRow; onClose: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const save = useAction(() => api.employees.setLogin(emp.id, { username: emp.login ? undefined : username, password }), { keys: [["employees"], ["activity"]], ok: emp.login ? "Password changed" : "Login created", done: onClose });
  return (
    <Modal title={emp.login ? `New password for ${emp.name}` : `Create a login for ${emp.name}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
        {emp.login ? <p className="text-sm text-muted">Username: <b className="text-fg">{emp.login.username ?? emp.login.email}</b>. Tell them the new password in person; it is not sent anywhere.</p>
          : <Field label="Username"><input className={inp} autoCapitalize="none" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ravi1 or their phone number" /></Field>}
        <Field label="Password (8+ characters, a letter and a number)"><input className={inp} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><button type="button" className={btnG} onClick={onClose}>Cancel</button><button className={btnP} disabled={save.isPending}>{emp.login ? "Change password" : "Create login"}</button></div>
      </form>
    </Modal>
  );
}

export default function Employees() {
  const { user } = useAuth();
  const allowed = can(user?.role, "employees.view"), manage = can(user?.role, "employees.manage");
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["employees"], queryFn: api.employees.list, enabled: allowed });
  const [form, setForm] = useState<EmployeeRow | "new" | null>(null);
  const [loginFor, setLoginFor] = useState<EmployeeRow | null>(null);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"active" | "left" | "all">("active");
  if (!allowed) return <StateBox kind="empty" text="You don't have access to the employee list." />;
  const rows = (data ?? []).filter((e) => (show === "all" || (show === "active") === e.active) && `${e.name} ${e.designation ?? ""} ${e.phone ?? ""} ${e.login?.username ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-3xl font-semibold tracking-tight">Employees</h1><p className="text-sm text-muted">People who work in this branch. Mark their attendance under Attendance.</p></div>
        {manage && <button className={btnP} onClick={() => setForm("new")}><Plus size={16} />Add employee</button>}
      </header>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <input className={inp} placeholder="Search by name, work, phone or username" aria-label="Search employees" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={inp} aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}><option value="active">Working</option><option value="left">Left</option><option value="all">Everyone</option></select>
      </div>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <StateBox kind="error" text="Employees could not be loaded." onRetry={refetch} />}
      {data && rows.length === 0 && <StateBox kind="empty" text={data.length ? "No employee matches." : "No employees yet. Add the first one."} />}
      {rows.length > 0 && (
        <ul className="glass overflow-hidden rounded-2xl border">
          {rows.map((e) => (
            <li key={e.id} {...(manage ? rowAction(() => setForm(e)) : {})} className={`flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 first:border-t-0 ${manage ? ROW_CLICK : ""}`}>
              <div className="min-w-0"><p className="truncate text-sm font-medium">{e.name}</p><p className="truncate text-xs text-muted">{[e.designation, e.phone].filter(Boolean).join(" · ") || "No details"}</p></div>
              <div className="flex flex-wrap items-center gap-2">
                {!e.active && <Badge tone="bad">Left</Badge>}
                {e.login ? <Badge tone="ok">Login: {e.login.username ?? e.login.email}</Badge> : <Badge tone="muted">No login</Badge>}
                {manage && <>
                  <button aria-label={e.login ? `New password for ${e.name}` : `Create login for ${e.name}`} title={e.login ? "New password" : "Create login"} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setLoginFor(e)}><KeyRound size={16} /></button>
                  <button aria-label={`Edit ${e.name}`} className="grid h-9 w-9 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setForm(e)}><Pencil size={16} /></button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {form && <EmployeeForm initial={form === "new" ? undefined : form} onClose={() => setForm(null)} />}
      {loginFor && <LoginForm emp={loginFor} onClose={() => setLoginFor(null)} />}
    </div>
  );
}
