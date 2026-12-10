import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "../api";
import type { AttDayRow, AttEntry, AttStatus } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import CheckInCard from "../components/CheckInCard";
import { daysIn, hhmm, monthIST, STATUSES, statusInfo, todayIST } from "../lib/attendance";
import { exportExcel } from "../lib/exportReport";
import { can } from "../lib/permissions";
import { Badge, Skeleton } from "../components/ui";
import { btnG, btnP, inp, StateBox } from "../components/ui/kit";
import { useAction } from "../components/ui/toast";

interface Draft { status: AttStatus | null; inTime: string; outTime: string; note: string }
const fromRow = (r: AttDayRow): Draft => ({ status: r.record?.status ?? null, inTime: hhmm(r.record?.inAt), outTime: hhmm(r.record?.outAt), note: r.record?.note ?? "" });
const same = (a: Draft, b: Draft) => a.status === b.status && a.inTime === b.inTime && a.outTime === b.outTime && a.note === b.note;

function Register({ canMark }: { canMark: boolean }) {
  const today = todayIST();
  const [date, setDate] = useState(today);
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["att-day", date], queryFn: () => api.attendance.day(date) });
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  useEffect(() => { if (data) setDraft(Object.fromEntries(data.rows.map((r) => [r.employeeId, fromRow(r)]))); }, [data]);
  const editable = canMark && date <= today;
  const changed = useMemo(() => (data?.rows ?? []).filter((r) => draft[r.employeeId] && !same(draft[r.employeeId], fromRow(r))), [data, draft]);
  const save = useAction(() => {
    const entries: AttEntry[] = changed.map((r) => {
      const d = draft[r.employeeId], timed = d.status === "present" || d.status === "half_day";
      return { employeeId: r.employeeId, status: d.status, inTime: timed && d.inTime ? d.inTime : undefined, outTime: timed && d.outTime ? d.outTime : undefined, note: d.status && d.note ? d.note : undefined };
    });
    return api.attendance.saveDay(date, entries);
  }, { keys: [["att-day"], ["att-month"], ["att-me"], ["activity"]], ok: "Attendance saved" });
  const set = (id: string, patch: Partial<Draft>) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const counts = STATUSES.map((s) => ({ ...s, n: Object.values(draft).filter((d) => d.status === s.key).length }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input className={`${inp} w-auto`} type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
        <div className="flex flex-wrap items-center gap-1.5 text-xs">{counts.map((c) => <Badge key={c.key} tone={c.tone}>{c.label}: {c.n}</Badge>)}</div>
      </div>
      <p className="text-xs text-muted sm:hidden">P = Present · H = Half day · A = Absent · L = Leave</p>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <StateBox kind="error" text="Attendance could not be loaded." onRetry={refetch} />}
      {data && data.rows.length === 0 && <StateBox kind="empty" text="No employees yet. Add them under Employees first." />}
      {data && data.rows.length > 0 && (
        <>
          {editable && <div className="flex justify-end"><button className={btnG} onClick={() => setDraft((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.status ? v : { ...v, status: "present" as const }])))}>Mark everyone not yet marked as present</button></div>}
          {!editable && canMark && <p className="text-sm text-muted">You can't mark attendance for a future date.</p>}
          <ul className="glass overflow-hidden rounded-2xl border">
            {data.rows.map((r) => {
              const d = draft[r.employeeId] ?? fromRow(r), timed = d.status === "present" || d.status === "half_day";
              return (
                <li key={r.employeeId} className="space-y-2.5 border-t border-border px-4 py-3.5 first:border-t-0 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{r.name}{!r.active && <span className="ml-2 text-xs text-muted">(left)</span>}</p><p className="truncate text-xs text-muted">{r.designation ?? ""}{r.record?.source === "self" && " · checked in by themselves"}</p></div>
                    <div className="flex gap-1" role="group" aria-label={`Attendance for ${r.name}`}>
                      {STATUSES.map((s) => (
                        <button key={s.key} type="button" disabled={!editable} aria-pressed={d.status === s.key} title={s.label}
                          onClick={() => set(r.employeeId, { status: d.status === s.key ? null : s.key })}
                          className={`h-9 min-w-[2.6rem] rounded-lg border px-2 text-xs font-semibold transition-colors disabled:opacity-60 ${d.status === s.key ? "border-transparent text-white" : "border-border text-muted hover:bg-surface-2"}`}
                          style={d.status === s.key ? { background: s.tone === "muted" ? "var(--muted)" : `var(--${s.tone})` } : undefined}>
                          <span className="sm:hidden">{s.letter}</span><span className="hidden sm:inline">{s.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {d.status && (
                    <div className="grid gap-2 sm:grid-cols-[7rem_7rem_1fr]">
                      {timed && <><input className={inp} type="time" aria-label={`In time, ${r.name}`} disabled={!editable} value={d.inTime} onChange={(e) => set(r.employeeId, { inTime: e.target.value })} /><input className={inp} type="time" aria-label={`Out time, ${r.name}`} disabled={!editable} value={d.outTime} onChange={(e) => set(r.employeeId, { outTime: e.target.value })} /></>}
                      <input className={`${inp} ${timed ? "" : "sm:col-span-3"}`} placeholder="Note (optional)" aria-label={`Note, ${r.name}`} disabled={!editable} value={d.note} onChange={(e) => set(r.employeeId, { note: e.target.value })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {editable && <div className="flex items-center justify-end gap-3"><span className="text-sm text-muted">{changed.length ? `${changed.length} unsaved ${changed.length === 1 ? "change" : "changes"}` : "No changes"}</span><button className={btnP} disabled={!changed.length || save.isPending} onClick={() => save.mutate(undefined)}>Save attendance</button></div>}
        </>
      )}
    </div>
  );
}

function Monthly() {
  const [month, setMonth] = useState(monthIST());
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["att-month", month], queryFn: () => api.attendance.month(month) });
  const n = daysIn(month);
  const grid = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of data?.records ?? []) m.set(`${r.employeeId}|${Number(r.date.slice(8, 10))}`, statusInfo(r.status).letter);
    return m;
  }, [data]);
  const sum = (id: string) => data?.summary.find((s) => s.employeeId === id) ?? { present: 0, halfDay: 0, absent: 0, leave: 0, payableDays: 0 };
  const download = () => {
    if (!data) return;
    void exportExcel({
      title: `Attendance ${month}`, subtitle: "P present, H half day, A absent, L leave. Payable days count a half day as 0.5.",
      columns: ["Employee", ...Array.from({ length: n }, (_, i) => String(i + 1)), "Present", "Half days", "Absent", "Leave", "Payable days"],
      rows: data.employees.map((e) => [e.name, ...Array.from({ length: n }, (_, i) => grid.get(`${e.id}|${i + 1}`) ?? ""), sum(e.id).present, sum(e.id).halfDay, sum(e.id).absent, sum(e.id).leave, sum(e.id).payableDays]),
    });
  };
  const tone: Record<string, string> = { P: "var(--ok)", H: "var(--warn)", A: "var(--bad)", L: "var(--muted)" };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input className={`${inp} w-auto`} type="month" max={monthIST()} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" />
        <button className={btnG} disabled={!data?.employees.length} onClick={download}><Download size={16} />Download Excel</button>
      </div>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <StateBox kind="error" text="The month could not be loaded." onRetry={refetch} />}
      {data && data.employees.length === 0 && <StateBox kind="empty" text="No employees or attendance for this month." />}
      {data && data.employees.length > 0 && (
        <div className="glass overflow-x-auto rounded-2xl border">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs text-muted">
              <th className="sticky left-0 z-10 bg-surface px-4 py-3 font-medium">Employee</th>
              {Array.from({ length: n }, (_, i) => <th key={i} className="px-1 py-3 text-center font-medium">{i + 1}</th>)}
              <th className="px-3 py-3 text-center font-medium">P</th><th className="px-3 py-3 text-center font-medium">H</th><th className="px-3 py-3 text-center font-medium">A</th><th className="px-3 py-3 text-center font-medium">L</th><th className="px-3 py-3 text-center font-medium">Payable</th>
            </tr></thead>
            <tbody>
              {data.employees.map((e) => {
                const s = sum(e.id);
                return (
                  <tr key={e.id} className="border-t border-border">
                    <td className="sticky left-0 z-10 whitespace-nowrap bg-surface px-4 py-2.5 font-medium">{e.name}</td>
                    {Array.from({ length: n }, (_, i) => { const l = grid.get(`${e.id}|${i + 1}`); return <td key={i} className="px-1 py-2.5 text-center text-xs font-semibold" style={l ? { color: tone[l] } : undefined}>{l ?? "·"}</td>; })}
                    <td className="px-3 py-2.5 text-center">{s.present}</td><td className="px-3 py-2.5 text-center">{s.halfDay}</td><td className="px-3 py-2.5 text-center">{s.absent}</td><td className="px-3 py-2.5 text-center">{s.leave}</td><td className="px-3 py-2.5 text-center font-semibold">{s.payableDays}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Mine() {
  const [month, setMonth] = useState(monthIST());
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["att-me", month], queryFn: () => api.attendance.me(month) });
  return (
    <div className="space-y-4">
      <CheckInCard showWhenUnlinked />
      {data?.linked && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input className={`${inp} w-auto`} type="month" max={monthIST()} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" />
            <div className="flex flex-wrap gap-1.5 text-xs"><Badge tone="ok">Present: {data.summary.present}</Badge><Badge tone="warn">Half days: {data.summary.halfDay}</Badge><Badge tone="bad">Absent: {data.summary.absent}</Badge><Badge tone="muted">Leave: {data.summary.leave}</Badge></div>
          </div>
          {data.records.length === 0 ? <StateBox kind="empty" text="No attendance recorded for this month." /> : (
            <ul className="glass overflow-hidden rounded-2xl border">
              {data.records.map((r) => (
                <li key={r.date} className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 first:border-t-0">
                  <span className="text-sm font-medium">{new Date(`${r.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="flex items-center gap-2 text-sm text-muted">{r.inAt && <>In {hhmm(r.inAt)}</>}{r.outAt && <> · Out {hhmm(r.outAt)}</>}<Badge tone={statusInfo(r.status).tone}>{statusInfo(r.status).label}</Badge></span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {isLoading && <Skeleton className="h-32" />}
      {isError && <StateBox kind="error" text="Your attendance could not be loaded." onRetry={refetch} />}
    </div>
  );
}

export default function Attendance() {
  const { user } = useAuth();
  const view = can(user?.role, "attendance.view"), mark = can(user?.role, "attendance.mark");
  const [tab, setTab] = useState<"register" | "monthly" | "mine">(view ? "register" : "mine");
  const tabs = [...(view ? [["register", "Daily register"], ["monthly", "Monthly"]] as const : []), ["mine", "My attendance"] as const];
  return (
    <div className="space-y-5">
      <header><h1 className="text-3xl font-semibold tracking-tight">Attendance</h1><p className="text-sm text-muted">{view ? "Mark who came today, or check a month at a glance." : "Check in when you arrive and check out when you leave."}</p></header>
      {tabs.length > 1 && (
        <div className="glass inline-flex rounded-xl border p-1" role="tablist">
          {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-9 rounded-lg px-4 text-sm font-medium ${tab === k ? "bg-surface-2 text-fg" : "text-muted"}`}>{l}</button>)}
        </div>
      )}
      {tab === "register" && view && <Register canMark={mark} />}
      {tab === "monthly" && view && <Monthly />}
      {tab === "mine" && <Mine />}
    </div>
  );
}
