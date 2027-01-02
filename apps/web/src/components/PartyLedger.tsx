import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, FileText, Phone } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { can } from "../lib/permissions";
import { dayOf, periodText, shortDay, statement, today, type Line, type Period } from "../lib/khata";
import { exportExcel } from "../lib/exportReport";
import { rs, statementPdf } from "../lib/khataPdf";
import PeriodPicker from "./PeriodPicker";
import { btnG, btnP, Modal } from "./ui/kit";
import { useToast } from "./ui/toast";

const HEAD = "#0752a8", GAVE = "#b00a20", GOT = "#007a50";
const rupee = (n: number) => `₹ ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(Math.abs(n))}`;
const ago = (day: string) => {
  const n = Math.round((Date.parse(today()) - Date.parse(day)) / 864e5);
  return n === 0 ? "Today" : n === 1 ? "Yesterday" : n > 1 && n < 31 ? `${n} days ago` : "";
};

function ReportDialog({ name, lines, onClose }: { name: string; lines: Line[]; onClose: () => void }) {
  const [period, setPeriod] = useState<Period>({ from: "", to: "" });
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const s = statement(lines, period);
  const run = async (kind: "pdf" | "xlsx") => {
    setBusy(true);
    try {
      if (kind === "pdf") await statementPdf([{ name, lines }], period);
      else await exportExcel({ title: `${name} statement`, subtitle: periodText(period), columns: ["Date", "Details", "Debit (you gave)", "Credit (you got)", "Balance"], moneyCols: [2, 3, 4],
        rows: [["", "Opening balance", "", "", s.opening], ...s.rows.map((r) => [r.day, r.label, r.gave || "", r.got || "", r.bal])], summary: [["Net balance", `${rs(Math.abs(s.closing))} ${s.closing < 0 ? "Dr (you will get)" : "Cr (you will give)"}`]] });
      onClose();
    } catch (e) { toast(e instanceof Error ? e.message : "The report could not be created.", "bad"); } finally { setBusy(false); }
  };
  return (
    <Modal title={`${name} report`} onClose={onClose}>
      <PeriodPicker value={period} onChange={setPeriod} />
      <p className="mt-3 text-sm text-muted">{s.rows.length} entries</p>
      <div className="mt-4 flex justify-end gap-2"><button className={btnG} disabled={busy} onClick={() => run("xlsx")}>Download Excel</button><button className={btnP} disabled={busy} onClick={() => run("pdf")}>Download PDF</button></div>
    </Modal>
  );
}

/** A party's khata: balance on top, every entry with the balance after it, "You gave / You got" at the bottom. */
export default function PartyLedger({ name, kind, phone, photo, lines, back, onSettings, onGave, onGot, onOpen, children }: {
  name: string; kind: "Supplier" | "Customer"; phone?: string; photo?: string; lines: Line[]; back: string;
  onSettings: () => void; onGave?: () => void; onGot?: () => void;
  /** Return true when the tap was handled (edit dialog); otherwise the entry's own page opens. */
  onOpen?: (l: Line) => boolean; children?: ReactNode;
}) {
  const nav = useNavigate();
  const { user } = useAuth();
  const [report, setReport] = useState(false);
  const s = statement(lines);
  const newest = [...s.rows].reverse();
  const tone = (bal: number) => (bal < 0 ? GAVE : GOT);
  const label = s.closing < 0 ? "You will get" : s.closing > 0 ? "You will give" : "Settled up";
  const open = (l: Line) => { if (l.id !== "saving" && !onOpen?.(l) && l.link) nav(l.link); };

  return (
    <div className="mx-auto max-w-2xl pb-20">
      <div className="-mx-4 -mt-6 px-4 pb-4 pt-3 text-white md:mx-0 md:mt-0 md:rounded-2xl" style={{ background: HEAD }}>
        <div className="flex items-center gap-3">
          <Link to={back} aria-label="Back to parties" className="p-1"><ArrowLeft size={24} /></Link>
          {photo ? <img src={photo} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white font-semibold" style={{ color: HEAD }}>{name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
          <button className="min-w-0 flex-1 text-left" onClick={onSettings}>
            <span className="flex items-center gap-2"><span className="truncate text-lg font-semibold">{name}</span><span className="shrink-0 rounded bg-white/25 px-1.5 py-0.5 text-xs">{kind}</span></span>
            <span className="block text-sm text-white/85">View settings</span>
          </button>
          {phone && <a href={`tel:${phone}`} aria-label={`Call ${name}`} className="p-2"><Phone size={22} /></a>}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-white px-5 py-4 text-slate-800">
          <span className="text-base font-semibold">{label}</span>
          <span className="text-xl font-bold tabular-nums" style={{ color: tone(s.closing) }}>{rupee(s.closing)}</span>
        </div>
      </div>

      {can(user?.role, "reports.export") && (
        <button className="glass -mx-4 flex w-[calc(100%+2rem)] flex-col items-center gap-1 border-b py-3 text-sm font-medium md:mx-0 md:mt-3 md:w-full md:rounded-xl md:border" onClick={() => setReport(true)}>
          <FileText size={22} />Report
        </button>
      )}
      {children}

      <div className="mt-4 grid grid-cols-[1fr_27%_27%] px-1 text-xs font-medium uppercase text-muted"><span>Entries</span><span className="text-center">You gave</span><span className="text-center">You got</span></div>
      {newest.length === 0 && <p className="py-10 text-center text-sm text-muted">No entries yet.</p>}
      {newest.map((r, i) => (
        <div key={`${r.kind}-${r.id}`}>
          {r.day !== (newest[i - 1] && newest[i - 1].day) && <p className="py-2.5 text-center text-xs text-muted">{shortDay(r.day)}{ago(r.day) ? ` • ${ago(r.day)}` : ""}</p>}
          <button className="glass mb-2 grid w-full grid-cols-[1fr_27%_27%] overflow-hidden rounded-lg border text-left" onClick={() => open(r)}>
            <span className="min-w-0 p-3">
              <span className="block text-sm">{shortDay(dayOf(r.date))}</span>
              <span className="mt-1.5 inline-block rounded px-1.5 py-0.5 text-xs tabular-nums" style={{ color: tone(r.bal), background: `${tone(r.bal)}14` }}>Bal. {rupee(r.bal)}</span>
              {r.label && <span className="mt-1.5 block text-sm text-muted [overflow-wrap:anywhere]">{r.label}</span>}
            </span>
            <span className="grid place-items-center px-1 text-sm font-semibold tabular-nums" style={{ color: GAVE, background: `${GAVE}0a` }}>{r.gave ? rupee(r.gave) : ""}</span>
            <span className="grid place-items-center px-1 text-sm font-semibold tabular-nums" style={{ color: GOT }}>{r.got ? rupee(r.got) : ""}</span>
          </button>
        </div>
      ))}

      {(onGave || onGot) && (
        <div className="glass-strong fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t px-4 py-3 md:bottom-0 md:left-[var(--sb-w)]">
          <div className="mx-auto grid max-w-2xl grid-cols-2 gap-3">
            <button className="h-12 rounded-lg text-sm font-bold uppercase text-white disabled:opacity-40" style={{ background: GAVE }} disabled={!onGave} onClick={onGave}>You gave ₹</button>
            <button className="h-12 rounded-lg text-sm font-bold uppercase text-white disabled:opacity-40" style={{ background: GOT }} disabled={!onGot} onClick={onGot}>You got ₹</button>
          </div>
        </div>
      )}
      {report && <ReportDialog name={name} lines={lines} onClose={() => setReport(false)} />}
    </div>
  );
}
