import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, LogIn, LogOut } from "lucide-react";
import { api } from "../api";
import { hhmm, monthIST, statusInfo } from "../lib/attendance";
import { Badge } from "./ui";
import { btnG, btnP } from "./ui/kit";
import { useAction } from "./ui/toast";

/** Check in / check out for an employee whose login is linked to their employee record. Times come from the server clock. */
export default function CheckInCard({ showWhenUnlinked }: { showWhenUnlinked?: boolean }) {
  const month = monthIST();
  const { data } = useQuery({ queryKey: ["att-me", month], queryFn: () => api.attendance.me(month) });
  const checkIn = useAction(() => api.attendance.checkIn(), { keys: [["att-me"], ["att-day"], ["att-month"]], ok: "Checked in" });
  const checkOut = useAction(() => api.attendance.checkOut(), { keys: [["att-me"], ["att-day"], ["att-month"]], ok: "Checked out" });
  if (!data) return null;
  if (!data.linked) {
    return showWhenUnlinked ? <p className="glass rounded-2xl border p-5 text-sm text-muted">Your login is not linked to an employee record, so there is nothing to check in to. Ask your manager to add you under Employees.</p> : null;
  }
  const r = data.todayRecord;
  return (
    <section className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5" aria-label="Today's attendance">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-surface-2"><CalendarCheck size={22} /></span>
        <div>
          <p className="text-sm font-semibold">Today's attendance</p>
          <p className="text-sm text-muted">
            {r?.status ? <><Badge tone={statusInfo(r.status).tone}>{statusInfo(r.status).label}</Badge>{r.inAt && <> &nbsp;In {hhmm(r.inAt)}</>}{r.outAt && <> · Out {hhmm(r.outAt)}</>}</> : "Not checked in yet"}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button className={btnP} disabled={!!r?.inAt || checkIn.isPending} onClick={() => checkIn.mutate(undefined)}><LogIn size={16} />Check in</button>
        <button className={btnG} disabled={!r?.inAt || !!r?.outAt || checkOut.isPending} onClick={() => checkOut.mutate(undefined)}><LogOut size={16} />Check out</button>
      </div>
    </section>
  );
}
