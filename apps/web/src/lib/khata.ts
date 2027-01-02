// Khata maths shared by the party screens and their downloads. Plus balance = you will give (Cr), minus = you will get (Dr).
import type { InvoiceRow, LedgerRow, SupplierPayment } from "../api/types";

export interface Line { id: string; date: string; label: string; gave: number; got: number; kind: "manual" | "pay" | "work" | "bill" | "return"; link?: string }
export interface Period { from: string; to: string }
export const r2 = (n: number) => Math.round(n * 100) / 100;

/** Calendar day (India) of a stored date. */
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const today = () => dayOf(new Date().toISOString());
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
export const shortDay = (day: string) => fmt(day, { day: "2-digit", month: "short", year: "2-digit" });
export const longDay = (day: string) => fmt(day, { day: "2-digit", month: "short", year: "numeric" });
export const monthName = (day: string) => fmt(day, { month: "long", year: "numeric" });
export const periodText = (p: Period) => (p.from || p.to ? `${p.from ? longDay(p.from) : "Start"} - ${longDay(p.to || today())}` : "All dates");

export function supplierLines(ledger: LedgerRow[], payments: SupplierPayment[]): Line[] {
  return [
    ...ledger.filter((l) => l.status === "active").map((l): Line => ({
      id: l.id, date: l.date, got: l.amount, gave: 0,
      kind: l.kind === "manual" ? "manual" : "work",
      label: l.kind === "manual" ? l.notes ?? "" : l.kind === "purchase" ? `${l.designNo} Purchase` : `${l.designNo} ${l.stage} ${l.qty} x ${l.rate}`,
      link: l.kind === "purchase" && l.purchaseId ? `/billing/purchase/${l.purchaseId}` : l.designId ? `/designs/${l.designId}` : undefined,
    })),
    ...payments.map((p): Line => ({ id: p.id, date: p.date, gave: p.amount, got: 0, kind: "pay", label: p.note ?? "" })),
  ];
}

export function customerLines(invoices: InvoiceRow[]): Line[] {
  return invoices.filter((i) => i.status === "confirmed").flatMap((i) => {
    const link = `/billing/${i.id}`;
    return [
      { id: i.id, date: i.date, label: `Bill ${i.no}`, gave: i.total, got: 0, kind: "bill" as const, link },
      ...(i.returns ?? []).map((r) => ({ id: r.id, date: r.date, label: `Return ${i.no}`, gave: 0, got: r.value, kind: "return" as const, link })),
      ...i.payments.map((p) => ({ id: p.id, date: p.date, label: `Payment ${i.no}${p.note ? ` - ${p.note}` : ""}`, gave: 0, got: p.amount, kind: "pay" as const, link })),
    ];
  });
}

/** Oldest first with a running balance; entries before `from` become the opening balance. */
export function statement(lines: Line[], p: Period = { from: "", to: "" }) {
  const sorted = [...lines].sort((a, b) => dayOf(a.date).localeCompare(dayOf(b.date)) || a.id.localeCompare(b.id));
  const opening = r2(sorted.filter((l) => p.from && dayOf(l.date) < p.from).reduce((s, l) => s + l.got - l.gave, 0));
  let bal = opening;
  const rows = sorted.filter((l) => { const d = dayOf(l.date); return (!p.from || d >= p.from) && (!p.to || d <= p.to); })
    .map((l) => ({ ...l, day: dayOf(l.date), bal: (bal = r2(bal + l.got - l.gave)) }));
  return { opening, rows, gave: r2(rows.reduce((s, l) => s + l.gave, 0)), got: r2(rows.reduce((s, l) => s + l.got, 0)), closing: bal };
}
