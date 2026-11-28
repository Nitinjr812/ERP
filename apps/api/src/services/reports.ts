import { Design, Ledger, StockItem, SupplierPayment } from "../models.js";
import { r2, sum } from "../calc.js";
import { activity } from "./admin.js";
import { confirmedRows, customers, ledgerRows, suppliers } from "./parties.js";
import { invoices, stock } from "./inventory.js";

const currentStage = (d: any) => d.stages.find((s: any) => s.required && s.status !== "Completed") ?? d.stages[d.stages.length - 1];

export const dashboard = {
  async get() {
    const [cs, ss, ds, items, rows, ledger, pays, acts] = await Promise.all([
      customers.list(), suppliers.list(), Design.find().sort({ createdAt: -1 }), StockItem.find(), confirmedRows(),
      Ledger.find({ status: "active" }), SupplierPayment.find(), activity.list(),
    ]);
    const nameOf = new Map(ss.map((s: any) => [s.id, s.name]));
    const summaries = ds.map((d: any) => {
      const s = currentStage(d);
      return { id: String(d._id), no: d.no, name: d.name, status: d.status, stage: s.name, workStatus: s.status, supplier: nameOf.get(s.supplierId), qty: d.qty, createdAt: d.createdAt };
    });
    const inProc = summaries.filter((x) => x.status === "in_process");
    const order = ["Grey Fabric", "Printer", "Cutting", "Accessories / Lace", "Embroidery", "Manual Work", "Custom Work", "Stitching", "Finishing", "Stock"];
    const names = [...new Set([...order, ...inProc.map((x) => x.stage)])];
    const txns = [
      ...ledger.map((l: any) => ({ id: String(l._id), supplier: nameOf.get(l.supplierId) ?? "", designNo: l.designNo, stage: l.stage, type: "work", amount: l.amount, date: l.date })),
      ...pays.map((p: any) => ({ id: String(p._id), supplier: nameOf.get(p.supplierId) ?? "", designNo: "-", stage: "Payment", type: "payment", amount: p.amount, date: p.date })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
    return {
      stats: { customers: cs.length, suppliers: ss.length, designs: summaries.length, inProcess: inProc.length, achieved: summaries.length - inProc.length, stockUnits: r2(sum(items.map((i: any) => i.qty))), totalSales: r2(sum(rows.map((r: any) => r.net))), pendingPayments: r2(sum(rows.map((r: any) => r.outstanding))) },
      pipeline: names.map((stage) => ({ stage, count: inProc.filter((x) => x.stage === stage).length })),
      recentSales: rows.slice(0, 5),
      recentCustomers: [...cs].sort((a: any, b: any) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 5),
      recentSupplierTxns: txns.slice(0, 4),
      recentDesigns: summaries.slice(0, 5),
      pendingWork: inProc.filter((x) => x.workStatus !== "Completed"),
      lowStock: items.filter((i: any) => i.qty < i.min).map((i: any) => i.toJSON()),
      activities: acts.slice(0, 6),
    };
  },
};

export const reports = {
  async data() {
    const [cs, ss, inv, mv, led, pays, st, ds] = await Promise.all([
      customers.list(), suppliers.list(), invoices.list(), stock.movements(), ledgerRows(), SupplierPayment.find(), stock.list(), Design.find().sort({ createdAt: -1 }),
    ]);
    const name = new Map(ss.map((s: any) => [s.id, s.name]));
    return {
      customers: cs, suppliers: ss, invoices: inv, movements: mv,
      ledger: led.map((l: any) => ({ ...l, supplier: name.get(l.supplierId) ?? "" })),
      payments: pays.map((p: any) => ({ ...p.toJSON(), supplier: name.get(p.supplierId) ?? "" })),
      stock: st, designs: ds.map((d: any) => d.toJSON()),
    };
  },
};

