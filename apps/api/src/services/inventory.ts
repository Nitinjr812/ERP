import crypto from "node:crypto";
import { CashEntry } from "../models.js";
import { Category, Customer, Invoice, StockItem, StockMovement, nextSeq } from "../models.js";
import { tx } from "../db.js";
import { calcLine, calcTotals, netOf, r2, rowOf, sum } from "../calc.js";
import { can } from "../access.js";
import { fail, type Actor } from "../http.js";
import { saveImage } from "../storage.js";
import { act, getSettings } from "./admin.js";
import { addCategory } from "./parties.js";
import { applyMovement } from "./stockcore.js";
import { postCash } from "./cashbook.js";

const uid = () => crypto.randomUUID();

const itemFields = (v: any, photo?: string) => ({ code: v.code.trim(), codeKey: v.code.trim().toLowerCase(), name: v.name.trim(), category: v.category, unit: v.unit, min: v.min, purchaseRate: v.purchaseRate, sellingRate: v.sellingRate, designNo: v.designNo || undefined, notes: v.notes || undefined, photo });

const dayStart = (d: string) => new Date(`${d}T00:00:00+05:30`);
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`);
/** The words shown for a stock movement in a statement: what happened and which bill or design it belongs to. */
const particulars = (m: any, item: any) => {
  const n = m.note ? ` ${m.note}` : "";
  switch (m.type) {
    case "opening": return "Opening stock";
    case "production": return `Made – design ${item.designNo ?? ""}`.trim();
    case "in": return /^opening/i.test(m.note ?? "") ? "Opening stock" : `Stock added${n}`;
    case "out": return `Stock removed${n}`;
    case "adjustment": return `Stock correction${n}`;
    case "sale": return `Sold – bill${n}`;
    case "sale_cancel": return `Bill${n} cancelled`;
    case "return": return `Sales return – bill${n}`;
    case "purchase": return `Purchased –${n}`;
    case "purchase_cancel": return `Purchase${n} cancelled`;
    case "consume": return `Used in design${n}`;
    case "consume_return": return `Returned from design${n}`;
    default: return `${m.type}${n}`;
  }
};

export const stock = {
  /** One item's story: what came in, what went out (with the bill or design number), the balance after each, and what is left worth. */
  async statement(id: string, q: { from?: string; to?: string } = {}) {
    const item = await StockItem.findById(id);
    if (!item) fail("Stock item not found.", 404);
    const all = await StockMovement.find({ itemId: id }).sort({ date: 1, _id: 1 });
    const from = q.from ? dayStart(q.from) : undefined, to = q.to ? dayEnd(q.to) : undefined;
    const before = from ? all.filter((m: any) => m.date < from) : [];
    const rows = all.filter((m: any) => (!from || m.date >= from) && (!to || m.date <= to));
    const openingQty = from ? (before.length ? before[before.length - 1].balanceAfter : 0) : 0;
    const lines = rows.map((m: any) => ({ id: String(m._id), date: m.date, type: m.type, particulars: particulars(m, item), ref: m.note, qtyIn: m.qty > 0 ? m.qty : 0, qtyOut: m.qty < 0 ? -m.qty : 0, balance: m.balanceAfter, by: m.by }));
    return {
      item: { id: String(item._id), code: item.code, name: item.name, category: item.category, unit: item.unit, designNo: item.designNo, photo: item.photo, notes: item.notes, purchaseRate: item.purchaseRate, sellingRate: item.sellingRate },
      from: q.from, to: q.to, openingQty, totalIn: r2(lines.reduce((a, l) => a + l.qtyIn, 0)), totalOut: r2(lines.reduce((a, l) => a + l.qtyOut, 0)),
      closingQty: lines.length ? lines[lines.length - 1].balance : openingQty, currentQty: item.qty,
      valueCost: r2(item.qty * item.purchaseRate), valueSelling: r2(item.qty * item.sellingRate), lines,
    };
  },
  async list() { return (await StockItem.find().sort({ name: 1 })).map((i) => i.toJSON()); },
  async categories() { return (await Category.find({ kind: "stock" }).sort({ _id: 1 })).map((c) => c.name); },
  async addCategory(name: string, actor: Actor) { return addCategory("stock", name, actor); },
  async create(v: any, actor: Actor) {
    const s = await getSettings();
    if (!s.units.includes(v.unit)) fail("Choose a unit from the list in Settings.");
    const photo = await saveImage(v.photo);
    return tx(async (session) => {
      const [item] = await StockItem.create([{ ...itemFields(v, photo), qty: 0, createdAt: new Date() }], { session });
      if (v.openingQty > 0) await applyMovement(session, String(item._id), "in", v.openingQty, "opening", String(item._id), { note: "Opening stock", by: actor.name });
      await act(actor, `Added stock item ${item.name}`);
      return item.toJSON();
    });
  },
  async update(id: string, v: any, actor: Actor) {
    const item = await StockItem.findByIdAndUpdate(id, { $set: itemFields(v, await saveImage(v.photo)) }, { new: true });
    if (!item) fail("Stock item not found.", 404);
    await act(actor, `Updated stock item ${item.name}`);
  },
  async move(id: string, v: { kind: "in" | "out"; qty: number; note?: string; override?: { reason: string } }, actor: Actor) {
    if (!(v.qty > 0)) fail("Enter a quantity greater than zero.");
    const settings = await getSettings();
    return tx(async (session) => {
      const item = await StockItem.findById(id).session(session);
      if (!item) fail("Stock item not found.", 404);
      const short = v.kind === "out" && v.qty > item!.qty;
      if (short) {
        if (!settings.allowNegativeOverride || !v.override || v.override.reason.trim().length < 3) fail(`Not enough stock. Available: ${item!.qty} ${item!.unit}.`);
        if (!(await can(actor.role, "stock.override"))) fail("You don't have permission to authorize negative stock.", 403);
      }
      const note = [v.note, short ? `Negative stock override: ${v.override!.reason}` : ""].filter(Boolean).join(" | ");
      await applyMovement(session, id, v.kind, v.kind === "in" ? v.qty : -v.qty, "manual", uid(), { note: note || undefined, allowNegative: short, by: actor.name });
    });
  },
  async movements(all = false) {
    const [mv, items] = await Promise.all([StockMovement.find().sort({ date: -1 }).limit(all ? 0 : 2000), StockItem.find()]);
    const by = new Map(items.map((i) => [String(i._id), i]));
    return mv.map((x) => { const it: any = by.get(x.itemId); return { ...x.toJSON(), itemName: it?.name ?? "Deleted item", itemCode: it?.code ?? "", unit: it?.unit ?? "" }; });
  },
};

async function buildItems(v: any) {
  const customer = await Customer.exists({ _id: v.customerId });
  if (!customer) fail("Choose a customer.");
  if (!Array.isArray(v.items) || !v.items.length) fail("Add at least one item.");
  const settings = await getSettings();
  const stockItems = await StockItem.find({ _id: { $in: v.items.map((l: any) => l.itemId) } });
  const items = v.items.map((l: any) => {
    const it = stockItems.find((x) => String(x._id) === l.itemId);
    if (!it) fail("A stock item on this bill no longer exists.");
    if (!(l.qty > 0)) fail(`Enter a quantity for ${it!.name}.`);
    if (!(l.rate >= 0)) fail(`Enter a valid rate for ${it!.name}.`);
    if (!(l.discount >= 0 && l.discount <= 100)) fail("Discount must be between 0 and 100.");
    const tax = l.taxId ? settings.taxes.find((t: any) => t.id === l.taxId) ?? fail("Unknown tax.") : undefined;
    const taxRate = tax?.rate ?? 0, taxInclusive = tax?.inclusive ?? false;
    return { id: uid(), itemId: l.itemId, photo: it!.photo, name: it!.name, code: it!.code, unit: it!.unit, qty: l.qty, rate: l.rate, discount: l.discount, taxId: tax?.id, taxName: tax?.name, taxRate, taxInclusive, ...calcLine({ qty: l.qty, rate: l.rate, discount: l.discount, taxRate, taxInclusive }) };
  });
  return { items, ...calcTotals(items) };
}

async function row(inv: any) {
  const c = await Customer.findById(inv.customerId);
  return rowOf(inv, c?.name ?? "Unknown");
}
async function loadInv(id: string, session?: any) {
  const inv = await Invoice.findById(id).session(session ?? null);
  if (!inv) fail("Invoice not found.", 404);
  return inv!;
}
const qtyByItem = (inv: any) => {
  const m = new Map<string, number>();
  inv.items.forEach((l: any) => m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.qty));
  return m;
};

export const invoices = {
  async list() {
    const [inv, cs] = await Promise.all([Invoice.find().sort({ date: -1, no: -1 }), Customer.find()]);
    const names = new Map(cs.map((c) => [String(c._id), c.name]));
    return inv.map((i) => rowOf(i, names.get(i.customerId) ?? "Unknown"));
  },
  async get(id: string) { return row(await loadInv(id)); },
  async create(v: any, actor: Actor) {
    const built = await buildItems(v);
    const s = await getSettings();
    const year = new Date().getFullYear();
    const head = s.invoice.includeYear ? `${s.invoice.prefix}-${year}-` : `${s.invoice.prefix}-`;
    const no = `${head}${String(await nextSeq(`invoice:${head}`)).padStart(s.invoice.digits, "0")}`;
    const inv = await Invoice.create({ no, customerId: v.customerId, date: new Date(v.date), status: "draft", ...built, payments: [], returns: [], notes: v.notes || undefined, createdBy: actor.name });
    await act(actor, `Created draft ${no}`);
    return row(inv);
  },
  /** Drafts and confirmed bills can be edited. On a confirmed bill the old quantities go back to stock and the new ones come out, in one step. */
  async update(id: string, v: any, actor: Actor) {
    const built = await buildItems(v);
    const stamp = `${id}:${uid()}`;
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status === "cancelled") fail("A cancelled bill can't be edited.");
      const live = inv.status === "confirmed";
      if (live && !(await can(actor.role, "billing.confirm"))) fail("You don't have permission to edit a confirmed bill.", 403);
      if (inv.returns.length) fail("This bill has returns, so it can't be edited. Delete it and make it again.");
      if (live) for (const [iid, q] of qtyByItem(inv)) await applyMovement(session, iid, "sale_cancel", q, "invoice-edit", stamp, { note: inv.no, by: actor.name });
      inv.set({ customerId: v.customerId, date: new Date(v.date), notes: v.notes || undefined, ...built });
      if (live) {
        if (netOf(inv).outstanding < 0 || inv.total + 0.005 < sum(inv.payments.map((x: any) => x.amount))) fail("The new total is less than what is already paid.");
        for (const [iid, q] of qtyByItem(inv)) await applyMovement(session, iid, "sale", -q, "invoice-edit", stamp, { note: inv.no, by: actor.name });
        const cust = await Customer.findById(inv.customerId).session(session);
        await CashEntry.updateMany({ source: "invoice-payment", sourceId: { $in: inv.payments.map((x: any) => x.id) } }, { $set: { party: cust?.name, partyId: inv.customerId } }, { session });
      }
      await inv.save({ session }); await act(actor, `Edited bill ${inv.no}`);
      return row(inv);
    });
  },
  /** Removes a bill completely: unsold goods go back to stock and its payments leave the cash book. */
  async remove(id: string, actor: Actor) {
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status === "confirmed") {
        const out = qtyByItem(inv);
        inv.returns.forEach((r: any) => r.lines.forEach((l: any) => out.set(l.itemId, r2((out.get(l.itemId) ?? 0) - l.qty))));
        for (const [iid, q] of out) if (q > 0) await applyMovement(session, iid, "sale_cancel", q, "invoice-delete", id, { note: inv.no, by: actor.name });
      }
      await CashEntry.deleteMany({ source: "invoice-payment", sourceId: { $in: inv.payments.map((x: any) => x.id) } }, { session });
      await inv.deleteOne({ session }); await act(actor, `Deleted bill ${inv.no}`);
    });
  },
  /** Draft -> Confirmed. Deducts stock exactly once, atomically. Re-confirming is a no-op. */
  async confirm(id: string, override: { reason: string } | undefined, actor: Actor) {
    const settings = await getSettings();
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status === "confirmed") return row(inv);
      if (inv.status === "cancelled") fail("A cancelled invoice can't be confirmed.");
      const need = qtyByItem(inv);
      const items = await StockItem.find({ _id: { $in: [...need.keys()] } }).session(session);
      const short = [...need].filter(([iid, q]) => (items.find((x) => String(x._id) === iid)?.qty ?? 0) < q).map(([iid, q]) => { const it: any = items.find((x) => String(x._id) === iid); return `${it?.name} (need ${q}, have ${it?.qty ?? 0})`; });
      if (short.length) {
        if (!settings.allowNegativeOverride || !override || override.reason.trim().length < 3) fail(`Insufficient stock: ${short.join(", ")}.`);
        if (!(await can(actor.role, "billing.override"))) fail("You don't have permission to authorize negative stock.", 403);
        inv.override = { by: actor.name, reason: override!.reason.trim() };
      }
      for (const [iid, q] of need) await applyMovement(session, iid, "sale", -q, "invoice", String(inv._id), { note: inv.no, allowNegative: short.length > 0, by: actor.name });
      inv.status = "confirmed"; inv.confirmedAt = new Date();
      await inv.save({ session }); await act(actor, `Confirmed invoice ${inv.no}`);
      return row(inv);
    });
  },
  /** Confirmed -> Cancelled. Restores stock exactly once. Blocked once payments or returns exist. */
  async cancel(id: string, actor: Actor) {
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status === "cancelled") return row(inv);
      if (inv.status !== "confirmed") fail("Only confirmed invoices can be cancelled.");
      if (inv.payments.length || inv.returns.length) fail("This invoice has payments or returns recorded, so it can't be cancelled.");
      for (const [iid, q] of qtyByItem(inv)) await applyMovement(session, iid, "sale_cancel", q, "invoice-cancel", String(inv._id), { note: inv.no, by: actor.name });
      inv.status = "cancelled"; inv.cancelledAt = new Date();
      await inv.save({ session }); await act(actor, `Cancelled invoice ${inv.no}`);
      return row(inv);
    });
  },
  async addPayment(id: string, v: { amount: number; date: string; method: string; note?: string }, actor: Actor) {
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status !== "confirmed") fail("Payments can only be added to confirmed invoices.");
      const { outstanding } = netOf(inv);
      if (!(v.amount > 0)) fail("Enter a payment amount greater than zero.");
      if (v.amount > outstanding + 0.005) fail(`The amount is more than the outstanding balance (${outstanding}).`);
      const pid = uid();
      inv.payments.push({ id: pid, amount: r2(v.amount), date: new Date(v.date), method: v.method, note: v.note || undefined });
      const cust = await Customer.findById(inv.customerId).session(session);
      await postCash(session, { date: new Date(v.date), type: "in", amount: v.amount, mode: v.method, party: cust?.name, partyId: inv.customerId, partyType: "customer", note: `Bill ${inv.no}`, source: "invoice-payment", sourceId: pid, by: actor.name });
      await inv.save({ session }); await act(actor, `Payment of ${v.amount} on ${inv.no}`);
    });
  },
  async returnItems(id: string, v: { lines: { itemId: string; qty: number }[]; note?: string }, actor: Actor) {
    return tx(async (session) => {
      const inv = await loadInv(id, session);
      if (inv.status !== "confirmed") fail("Returns can only be made against confirmed invoices.");
      const lines = v.lines.filter((l) => l.qty > 0);
      if (!lines.length) fail("Enter a quantity to return.");
      const sold = qtyByItem(inv);
      const back = new Map<string, number>();
      inv.returns.forEach((r: any) => r.lines.forEach((l: any) => back.set(l.itemId, (back.get(l.itemId) ?? 0) + l.qty)));
      const rid = uid();
      const out = lines.map((l) => {
        const left = (sold.get(l.itemId) ?? 0) - (back.get(l.itemId) ?? 0);
        if (l.qty > left) fail(`You can return at most ${left} of an item on this bill.`);
        const rows = inv.items.filter((x: any) => x.itemId === l.itemId);
        return { itemId: l.itemId, name: rows[0]?.name ?? "Item", qty: l.qty, value: r2((sum(rows.map((x: any) => x.total)) / sum(rows.map((x: any) => x.qty))) * l.qty) };
      });
      for (const l of out) await applyMovement(session, l.itemId, "return", l.qty, "return", rid, { note: inv.no, by: actor.name });
      inv.returns.push({ id: rid, date: new Date(), by: actor.name, note: v.note || undefined, lines: out, value: r2(sum(out.map((l) => l.value))) });
      await inv.save({ session }); await act(actor, `Sales return on ${inv.no}`);
    });
  },
};
