import type { ReportData } from "../api/types";
import type { ReportTable } from "./exportReport";
import { customerLines, dayOf, periodText, statement, supplierLines, type Line, type Period } from "./khata";
import { partyListPdf, rs, statementPdf } from "./khataPdf";

interface Party { id: string; name: string; details: string; outstanding: number }
const linesFor = (d: ReportData, kind: "customers" | "suppliers", id: string): Line[] =>
  kind === "suppliers" ? supplierLines(d.ledger.filter((l) => l.supplierId === id), d.payments.filter((p) => p.supplierId === id)) : customerLines(d.invoices.filter((i) => i.customerId === id));

/**
 * The party list (or every entry of those parties) for the chosen dates.
 * With a From date only parties that have entries in the dates are listed; balances are as on the To date.
 */
export function partyReport(kind: "customers" | "suppliers", parties: Party[], period: Period, details: boolean, data?: ReportData): ReportTable {
  const dated = !!(period.from || period.to);
  if ((dated || details) && !data) throw new Error("Entries are still loading. Try again in a moment.");
  const one = kind === "suppliers" ? "Supplier" : "Customer";
  const picked = parties.map((p) => {
    const lines = data ? linesFor(data, kind, p.id) : [];
    const s = statement(lines, period);
    const balance = dated ? s.closing : kind === "suppliers" ? p.outstanding : -p.outstanding;
    return { ...p, lines, s, balance };
  }).filter((p) => !period.from || p.s.rows.length);
  if (!picked.length) throw new Error(`No ${one.toLowerCase()} has entries in these dates.`);

  if (details) return {
    title: `${one} entry details`, subtitle: periodText(period),
    columns: ["Party", "Date", "Details", "Debit (you gave)", "Credit (you got)", "Balance"],
    rows: picked.flatMap((p) => p.s.rows.map((r) => [p.name, dayOf(r.date), r.label, r.gave || "", r.got || "", r.bal])), moneyCols: [3, 4, 5],
    pdf: () => statementPdf(picked.map((p) => ({ name: p.name, lines: p.lines })), period),
  };
  const get = picked.reduce((a, p) => a + Math.max(0, -p.balance), 0), give = picked.reduce((a, p) => a + Math.max(0, p.balance), 0);
  return {
    title: `${one} list report`, subtitle: periodText(period), columns: [one, "Details", "You will get", "You will give"], moneyCols: [2, 3],
    rows: picked.map((p) => [p.name, p.details, p.balance < 0 ? -p.balance : "", p.balance > 0 ? p.balance : ""]),
    summary: [["You will get", rs(get)], ["You will give", rs(give)]],
    pdf: () => partyListPdf(one, picked, period),
  };
}
