import type { InvoiceItem, Tax } from "../api/types";

export const r2 = (n: number) => Math.round(n * 100) / 100;

export interface CalcLine { qty: number; rate: number; discount: number; taxRate: number; taxInclusive: boolean }

/** Discount is a percentage of the line. Inclusive tax is already inside the rate; exclusive tax is added on top. */
export function calcLine(l: CalcLine) {
  const gross = l.qty * l.rate;
  const base = gross * (1 - l.discount / 100);
  const taxable = l.taxInclusive ? base / (1 + l.taxRate / 100) : base;
  const tax = l.taxInclusive ? base - taxable : (base * l.taxRate) / 100;
  return { gross: r2(gross), discountAmt: r2(gross - base), taxable: r2(taxable), tax: r2(tax), total: r2(taxable + tax) };
}

export function calcTotals(lines: { gross: number; discountAmt: number; tax: number; total: number }[]) {
  const sum = (f: (l: (typeof lines)[number]) => number) => r2(lines.reduce((s, l) => s + f(l), 0));
  return { subtotal: sum((l) => l.gross), discountTotal: sum((l) => l.discountAmt), taxTotal: sum((l) => l.tax), total: sum((l) => l.total) };
}

export function makeLine(
  id: string,
  it: { id: string; name: string; code: string; unit: string },
  v: { qty: number; rate: number; discount: number; tax?: Tax },
): InvoiceItem {
  const taxRate = v.tax?.rate ?? 0;
  const taxInclusive = v.tax?.inclusive ?? false;
  return {
    id, itemId: it.id, name: it.name, code: it.code, unit: it.unit, qty: v.qty, rate: v.rate, discount: v.discount,
    taxId: v.tax?.id, taxName: v.tax?.name, taxRate, taxInclusive, ...calcLine({ qty: v.qty, rate: v.rate, discount: v.discount, taxRate, taxInclusive }),
  };
}
