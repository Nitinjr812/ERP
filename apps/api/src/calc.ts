// Billing math. Mirrors apps/web/src/lib/billing.ts: keep the two identical (move to packages/shared later).
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

export function calcLine(l: { qty: number; rate: number; discount: number; taxRate: number; taxInclusive: boolean }) {
  const gross = l.qty * l.rate;
  const base = gross * (1 - l.discount / 100);
  const taxable = l.taxInclusive ? base / (1 + l.taxRate / 100) : base;
  const tax = l.taxInclusive ? base - taxable : (base * l.taxRate) / 100;
  return { gross: r2(gross), discountAmt: r2(gross - base), taxable: r2(taxable), tax: r2(tax), total: r2(taxable + tax) };
}
export function calcTotals(lines: { gross: number; discountAmt: number; tax: number; total: number }[]) {
  return { subtotal: r2(sum(lines.map((l) => l.gross))), discountTotal: r2(sum(lines.map((l) => l.discountAmt))), taxTotal: r2(sum(lines.map((l) => l.tax))), total: r2(sum(lines.map((l) => l.total))) };
}
export function netOf(inv: any) {
  const paid = r2(sum(inv.payments.map((p: any) => p.amount)));
  const returned = r2(sum(inv.returns.map((r: any) => r.value)));
  const net = r2(inv.total - returned);
  const outstanding = inv.status === "confirmed" ? Math.max(0, r2(net - paid)) : 0;
  const payStatus = inv.status === "confirmed" && outstanding <= 0.005 ? "Paid" : paid > 0 ? "Partially Paid" : "Unpaid";
  return { paid, returned, net, outstanding, payStatus };
}
export const rowOf = (inv: any, customer: string) => ({ ...inv.toJSON(), customer, ...netOf(inv) });
