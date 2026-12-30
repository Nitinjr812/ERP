import { Category, Customer, Invoice, Ledger, Supplier, SupplierPayment } from "../models.js";
import { netOf, r2, rowOf, sum } from "../calc.js";
import { fail, type Actor } from "../http.js";
import { saveImage } from "../storage.js";
import { act } from "./admin.js";
import { postCash } from "./cashbook.js";

const customerFields = (v: any) => ({ name: v.name.trim(), phone: v.phone.trim(), altPhone: v.altPhone || undefined, city: v.city ?? "", address: v.address || undefined, business: v.business || undefined, notes: v.notes || undefined });

async function confirmedRows(customerId?: string) {
  const [inv, cs] = await Promise.all([Invoice.find({ status: "confirmed", ...(customerId ? { customerId } : {}) }).sort({ date: -1 }), Customer.find(customerId ? { _id: customerId } : {})]);
  const names = new Map(cs.map((c) => [String(c._id), c.name]));
  return inv.map((i) => rowOf(i, names.get(i.customerId) ?? "Unknown"));
}
export { confirmedRows };

export const customers = {
  async list() {
    const [cs, rows] = await Promise.all([Customer.find(), confirmedRows()]);
    return cs.map((c) => {
      const mine = rows.filter((r: any) => r.customerId === String(c._id));
      return { ...c.toJSON(), totalSales: r2(sum(mine.map((r: any) => r.net))), outstanding: r2(sum(mine.map((r: any) => r.outstanding))) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  },
  async get(id: string) {
    const customer = await Customer.findById(id);
    if (!customer) fail("Customer not found.", 404);
    const invoices = await confirmedRows(id);
    return { customer, invoices, totals: { totalSales: r2(sum(invoices.map((r: any) => r.net))), paid: r2(sum(invoices.map((r: any) => r.paid))), outstanding: r2(sum(invoices.map((r: any) => r.outstanding))) } };
  },
  async create(v: any, actor: Actor) {
    const c = await Customer.create({ ...customerFields(v), createdAt: new Date() });
    await act(actor, `Added customer ${c.name}`); return c;
  },
  async update(id: string, v: any, actor: Actor) {
    const c = await Customer.findByIdAndUpdate(id, { $set: customerFields(v) }, { new: true });
    if (!c) fail("Customer not found.", 404);
    await act(actor, `Updated customer ${c.name}`); return c;
  },
  async remove(id: string, actor: Actor) {
    if (await Invoice.exists({ customerId: id })) fail("This customer has invoices, so it can't be deleted.", 409);
    const c = await Customer.findByIdAndDelete(id);
    if (!c) fail("Customer not found.", 404);
    await act(actor, `Deleted customer ${c.name}`);
  },
};

async function supplierTotals(ids?: string[]) {
  const [led, pay] = await Promise.all([Ledger.find(ids ? { supplierId: { $in: ids } } : {}), SupplierPayment.find(ids ? { supplierId: { $in: ids } } : {})]);
  return (sid: string) => {
    const work = r2(sum(led.filter((l) => l.supplierId === sid && l.status === "active").map((l) => l.amount)));
    const paid = r2(sum(pay.filter((p) => p.supplierId === sid).map((p) => p.amount)));
    return { work, paid, outstanding: r2(work - paid) };
  };
}
export async function ledgerRows(sid?: string) {
  const [led, pay] = await Promise.all([Ledger.find(sid ? { supplierId: sid } : {}), SupplierPayment.find(sid ? { supplierId: sid } : {})]);
  return led.map((l) => {
    const paid = r2(sum(pay.filter((p) => p.ledgerId === String(l._id)).map((p) => p.amount)));
    return { ...l.toJSON(), paid, outstanding: l.status === "cancelled" ? 0 : r2(l.amount - paid) };
  });
}

const supplierFields = (v: any, photo?: string) => ({ name: v.name.trim(), phone: v.phone.trim(), category: v.category, address: v.address || undefined, notes: v.notes || undefined, photo });

export const suppliers = {
  async list() {
    const [ss, totals] = await Promise.all([Supplier.find(), supplierTotals()]);
    return ss.map((s) => ({ ...s.toJSON(), ...totals(String(s._id)) })).sort((a, b) => a.name.localeCompare(b.name));
  },
  async categories() { return (await Category.find({ kind: "supplier" }).sort({ _id: 1 })).map((c) => c.name); },
  async addCategory(name: string, actor: Actor) { return addCategory("supplier", name, actor); },
  async get(id: string) {
    const supplier = await Supplier.findById(id);
    if (!supplier) fail("Supplier not found.", 404);
    const [ledger, payments, totals] = await Promise.all([ledgerRows(id), SupplierPayment.find({ supplierId: id }).sort({ date: -1 }), supplierTotals([id])]);
    return { supplier, ledger: ledger.sort((a, b) => +new Date(b.date) - +new Date(a.date)), payments, totals: totals(id) };
  },
  async create(v: any, actor: Actor) {
    const s = await Supplier.create({ ...supplierFields(v, await saveImage(v.photo)), createdAt: new Date() });
    await act(actor, `Added supplier ${s.name}`); return s;
  },
  async update(id: string, v: any, actor: Actor) {
    const s = await Supplier.findByIdAndUpdate(id, { $set: supplierFields(v, await saveImage(v.photo)) }, { new: true });
    if (!s) fail("Supplier not found.", 404);
    await act(actor, `Updated supplier ${s.name}`); return s;
  },
  async addPayment(supplierId: string, v: { amount: number; date: string; note?: string; ledgerId?: string; method?: string }, actor: Actor) {
    const s = await Supplier.findById(supplierId);
    if (!s) fail("Supplier not found.", 404);
    if (!(v.amount > 0)) fail("Enter a payment amount greater than zero.");
    if (v.ledgerId) {
      const row = (await ledgerRows(supplierId)).find((l) => String(l.id) === v.ledgerId);
      if (!row) fail("That work entry was not found.");
      if (row!.status === "cancelled") fail("That work entry was reversed.");
      if (v.amount > row!.outstanding + 0.005) fail(`This entry has only ${row!.outstanding} outstanding.`);
    }
    const pay = await SupplierPayment.create({ supplierId, amount: r2(v.amount), date: new Date(v.date), method: v.method || "Cash", note: v.note || undefined, ledgerId: v.ledgerId || undefined });
    await postCash(null, { date: new Date(v.date), type: "out", amount: v.amount, mode: v.method || "Cash", party: s.name, partyId: supplierId, partyType: "supplier", note: v.note || "Supplier payment", source: "supplier-payment", sourceId: String(pay._id), by: actor.name });
    await act(actor, `Recorded payment of ${v.amount} to ${s.name}`);
  },
};

export async function addCategory(kind: "supplier" | "stock", name: string, actor: Actor) {
  const n = String(name).trim();
  if (n.length < 2) fail("Enter a category name.");
  if (await Category.exists({ kind, key: n.toLowerCase() })) fail("That category already exists.", 409);
  await Category.create({ kind, name: n, key: n.toLowerCase() });
  await act(actor, `Added ${kind} category ${n}`);
  return n;
}
export { netOf };
