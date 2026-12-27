import type { ReportData } from "../api/types";
import { currentStage } from "./design";
import { inputDate } from "./format";

export interface Built { columns: string[]; rows: { cells: (string | number)[]; date?: string; cat?: string; photo?: string }[]; money: number[]; catLabel?: string }
export interface Def { id: string; label: string; build: (d: ReportData) => Built }
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const live = (d: ReportData) => d.invoices.filter((i) => i.status === "confirmed");
const pad = (n: number) => String(n).padStart(2, "0");
const weekStart = (day: string) => {
  const dt = new Date(`${day}T00:00:00`);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
};

function groupSales(d: ReportData, key: (day: string) => string): Built {
  const g = new Map<string, { n: number; t: number }>();
  live(d).forEach((i) => { const k = key(inputDate(i.date)); const x = g.get(k) ?? { n: 0, t: 0 }; x.n++; x.t += i.net; g.set(k, x); });
  return { columns: ["Period", "Invoices", "Sales"], money: [2], rows: [...g].sort((a, b) => b[0].localeCompare(a[0])).map(([k, x]) => ({ cells: [k, x.n, x.t], date: k.length === 7 ? `${k}-01` : k })) };
}
const customerSales = (d: ReportData): Built => ({
  columns: ["Customer", "City", "Bills", "Sales", "Paid", "Outstanding"], money: [3, 4, 5],
  rows: d.customers.map((c) => { const inv = live(d).filter((i) => i.customerId === c.id); return { cells: [c.name, c.city, inv.length, sum(inv.map((i) => i.net)), sum(inv.map((i) => i.paid)), sum(inv.map((i) => i.outstanding))], cat: c.city || "No city" }; }),
  catLabel: "City",
});
const stockCat = (d: ReportData, itemId: string) => d.stock.find((s) => s.id === itemId)?.category ?? "";

export const REPORTS: Record<string, Def[]> = {
  customers: [
    { id: "sales", label: "Customer-wise sales", build: customerSales },
    { id: "outstanding", label: "Outstanding balances", build: (d) => ({ columns: ["Customer", "Phone", "City", "Outstanding"], money: [3], catLabel: "City", rows: d.customers.filter((c) => c.outstanding > 0).map((c) => ({ cells: [c.name, c.phone, c.city, c.outstanding], cat: c.city || "No city" })) }) },
    { id: "history", label: "Transaction history", build: (d) => ({ columns: ["Date", "Customer", "Type", "Reference", "Amount"], money: [4], catLabel: "Type", rows: live(d).flatMap((i) => [
      { cells: [inputDate(i.date), i.customer, "Bill", i.no, i.total], date: inputDate(i.date), cat: "Bill" },
      ...i.payments.map((p) => ({ cells: [inputDate(p.date), i.customer, "Payment", i.no, p.amount], date: inputDate(p.date), cat: "Payment" })),
    ]) }) },
  ],
  suppliers: [
    { id: "work", label: "Supplier-wise work", build: (d) => ({ columns: ["Supplier", "Category", "Total work", "Paid", "Outstanding"], money: [2, 3, 4], catLabel: "Category", rows: d.suppliers.map((s) => ({ cells: [s.name, s.category, s.work, s.paid, s.outstanding], cat: s.category, photo: s.photo })) }) },
    { id: "history", label: "Transaction history", build: (d) => ({ columns: ["Date", "Supplier", "Type", "Design", "Stage", "Amount"], money: [5], catLabel: "Type", rows: [
      ...d.ledger.map((l) => ({ cells: [inputDate(l.date), l.supplier, l.status === "cancelled" ? "Work (reversed)" : "Work", l.designNo, l.stage, l.status === "cancelled" ? 0 : l.amount], date: inputDate(l.date), cat: "Work" })),
      ...d.payments.map((p) => ({ cells: [inputDate(p.date), p.supplier, "Payment", "-", p.note ?? "-", p.amount], date: inputDate(p.date), cat: "Payment" })),
    ] }) },
  ],
  stock: [
    { id: "current", label: "Current stock", build: (d) => ({ columns: ["Item", "Code", "Category", "Qty", "Unit", "Cost value", "Selling value"], money: [5, 6], catLabel: "Category", rows: d.stock.map((i) => ({ cells: [i.name, i.code, i.category, i.qty, i.unit, i.qty * i.purchaseRate, i.qty * i.sellingRate], cat: i.category, photo: i.photo })) }) },
    { id: "in", label: "Stock in", build: (d) => ({ columns: ["Date", "Item", "Type", "Qty", "Reference"], money: [], catLabel: "Category", rows: d.movements.filter((x) => x.qty > 0).map((x) => ({ cells: [inputDate(x.date), x.itemName, x.type, x.qty, `${x.sourceType} #${x.sourceId.slice(0, 6)}`], date: inputDate(x.date), cat: stockCat(d, x.itemId) })) }) },
    { id: "out", label: "Stock out", build: (d) => ({ columns: ["Date", "Item", "Type", "Qty", "Reference"], money: [], catLabel: "Category", rows: d.movements.filter((x) => x.qty < 0).map((x) => ({ cells: [inputDate(x.date), x.itemName, x.type, Math.abs(x.qty), `${x.sourceType} #${x.sourceId.slice(0, 6)}`], date: inputDate(x.date), cat: stockCat(d, x.itemId) })) }) },
    { id: "datewise", label: "Date-wise movements", build: (d) => ({ columns: ["Date", "Item", "Type", "Change", "Balance"], money: [], catLabel: "Category", rows: d.movements.map((x) => ({ cells: [inputDate(x.date), x.itemName, x.type, x.qty, x.balanceAfter], date: inputDate(x.date), cat: stockCat(d, x.itemId) })) }) },
    { id: "category", label: "Category-wise stock", build: (d) => { const g = new Map<string, { n: number; u: number; c: number; s: number }>(); d.stock.forEach((i) => { const x = g.get(i.category) ?? { n: 0, u: 0, c: 0, s: 0 }; x.n++; x.u += i.qty; x.c += i.qty * i.purchaseRate; x.s += i.qty * i.sellingRate; g.set(i.category, x); }); return { columns: ["Category", "Items", "Units", "Cost value", "Selling value"], money: [3, 4], rows: [...g].map(([k, x]) => ({ cells: [k, x.n, x.u, x.c, x.s], cat: k })), catLabel: "Category" }; } },
    { id: "design", label: "Design-wise stock", build: (d) => ({ columns: ["Design", "Item", "Qty", "Cost value"], money: [3], rows: d.stock.filter((i) => i.designNo).map((i) => ({ cells: [i.designNo!, i.name, i.qty, i.qty * i.purchaseRate], cat: i.category, photo: i.photo })), catLabel: "Category" }) },
  ],
  designs: [
    { id: "inprocess", label: "In process designs", build: (d) => ({ columns: ["Design", "Name", "Current stage", "Status", "Qty", "Created"], money: [], catLabel: "Stage", rows: d.designs.filter((x) => x.status === "in_process").map((x) => { const s = currentStage(x); return { cells: [x.no, x.name, s.name, s.status, x.qty, inputDate(x.createdAt)], date: inputDate(x.createdAt), cat: s.name, photo: x.photos?.[0] }; }) }) },
    { id: "achieved", label: "Achieved designs", build: (d) => ({ columns: ["Design", "Name", "Final qty", "Completed"], money: [], rows: d.designs.filter((x) => x.status === "achieved").map((x) => ({ cells: [x.no, x.name, x.finalQty ?? 0, inputDate(x.achievedAt)], date: inputDate(x.achievedAt), photo: x.photos?.[0] })) }) },
    { id: "history", label: "Design-wise production history", build: (d) => ({ columns: ["Design", "Stage", "Supplier", "Qty", "Rate", "Amount", "Status"], money: [4, 5], catLabel: "Stage", rows: d.designs.flatMap((x) => x.stages.filter((s) => s.supplierId || s.status !== "Pending").map((s) => ({ cells: [x.no, s.name, d.suppliers.find((p) => p.id === s.supplierId)?.name ?? "-", s.qty ?? 0, s.rate ?? 0, s.amount ?? 0, s.status], date: inputDate(s.startDate ?? x.createdAt), cat: s.name }))) }) },
    { id: "pending", label: "Stage-wise pending work", build: (d) => { const g = new Map<string, { n: number; u: number }>(); d.designs.filter((x) => x.status === "in_process").forEach((x) => { const s = currentStage(x); const e = g.get(s.name) ?? { n: 0, u: 0 }; e.n++; e.u += x.qty; g.set(s.name, e); }); return { columns: ["Stage", "Designs waiting", "Units"], money: [], rows: [...g].map(([k, x]) => ({ cells: [k, x.n, x.u], cat: k })), catLabel: "Stage" }; } },
    { id: "supplier", label: "Supplier-wise production", build: (d) => { const g = new Map<string, { n: number; a: number }>(); d.ledger.filter((l) => l.status === "active").forEach((l) => { const e = g.get(l.supplier) ?? { n: 0, a: 0 }; e.n++; e.a += l.amount; g.set(l.supplier, e); }); return { columns: ["Supplier", "Work entries", "Work amount"], money: [2], rows: [...g].map(([k, x]) => ({ cells: [k, x.n, x.a] })) }; } },
  ],
  sales: [
    { id: "invoices", label: "Invoice history", build: (d) => ({ columns: ["Invoice", "Date", "Customer", "Status", "Total", "Paid", "Outstanding"], money: [4, 5, 6], catLabel: "Status", rows: d.invoices.map((i) => ({ cells: [i.no, inputDate(i.date), i.customer, i.status, i.total, i.paid, i.outstanding], date: inputDate(i.date), cat: i.status })) }) },
    { id: "daily", label: "Daily sales", build: (d) => groupSales(d, (x) => x) },
    { id: "weekly", label: "Weekly sales (week starting)", build: (d) => groupSales(d, weekStart) },
    { id: "monthly", label: "Monthly sales", build: (d) => groupSales(d, (x) => x.slice(0, 7)) },
    { id: "customer", label: "Customer-wise sales", build: customerSales },
    { id: "payments", label: "Payment report", build: (d) => ({ columns: ["Date", "Invoice", "Customer", "Method", "Amount"], money: [4], catLabel: "Method", rows: live(d).flatMap((i) => i.payments.map((p) => ({ cells: [inputDate(p.date), i.no, i.customer, p.method, p.amount], date: inputDate(p.date), cat: p.method }))) }) },
  ],
};
