import type { InvoiceRow, LedgerRow, SupplierPayment } from "../api/types";
import { inputDate } from "./format";
import { inr, type ReportTable } from "./exportReport";

type Line = { date: string; what: string; got: number; gave: number };

/** Every entry of the chosen parties, oldest first, with a running balance (plus = you will give, minus = you will get). */
export function partyEntries(d: { ledger: LedgerRow[]; payments: SupplierPayment[]; invoices: InvoiceRow[] }, kind: "customers" | "suppliers", parties: { id: string; name: string }[]): ReportTable {
  const rows: (string | number)[][] = [];
  let total = 0;
  for (const p of parties) {
    const lines: Line[] = kind === "suppliers"
      ? [
          ...d.ledger.filter((l) => l.supplierId === p.id && l.status === "active").map((l) => ({ date: l.date, what: l.kind === "manual" ? l.notes || "You got" : `${l.designNo} ${l.stage}`, got: l.amount, gave: 0 })),
          ...d.payments.filter((x) => x.supplierId === p.id).map((x) => ({ date: x.date, what: x.note || "Payment", got: 0, gave: x.amount })),
        ]
      : d.invoices.filter((i) => i.customerId === p.id && i.status === "confirmed").flatMap((i) => [
          { date: i.date, what: `Bill ${i.no}`, got: 0, gave: i.total },
          ...(i.returns ?? []).map((r) => ({ date: r.date, what: `Return ${i.no}`, got: r.value, gave: 0 })),
          ...i.payments.map((x) => ({ date: x.date, what: `Payment ${i.no}`, got: x.amount, gave: 0 })),
        ]);
    let bal = 0;
    for (const l of lines.sort((a, b) => a.date.localeCompare(b.date))) {
      bal = Math.round((bal + l.got - l.gave) * 100) / 100;
      rows.push([p.name, inputDate(l.date), l.what, l.gave || "", l.got || "", bal]);
    }
    total += bal;
  }
  return { title: `${kind === "suppliers" ? "Supplier" : "Customer"} entry details`, subtitle: `${rows.length} entries. Balance: plus = you will give, minus = you will get`, columns: ["Party", "Date", "Details", "You gave", "You got", "Balance"], rows, moneyCols: [3, 4, 5], summary: [["Net balance", inr(total)]] };
}
