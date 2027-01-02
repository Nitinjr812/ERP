import crypto from "node:crypto";
import { CashEntry, Ledger, Purchase, StockItem, Supplier, SupplierPayment, nextSeq } from "../models.js";
import { tx } from "../db.js";
import { r2, sum } from "../calc.js";
import { fail, type Actor } from "../http.js";
import { saveImage } from "../storage.js";
import { act, getSettings } from "./admin.js";
import { postCash } from "./cashbook.js";
import { applyMovement } from "./stockcore.js";

const uid = () => crypto.randomUUID();
const paidOf = (p: any) => r2(sum((p.payments ?? []).map((x: any) => x.amount)));
const view = (p: any, supplierName?: string) => ({ ...p.toJSON(), supplierName, paid: paidOf(p), outstanding: p.status === "cancelled" ? 0 : r2(p.total - paidOf(p)) });
const pad = (n: number, w = 4) => String(n).padStart(w, "0");

interface Line { itemId?: string; newItem?: { name: string; code?: string; category: string; unit: string; sellingRate?: number; notes?: string }; qty: number; rate: number; photo?: string }

/** A purchase bill: buying goods from a supplier. It adds the goods to stock straight away (with their photos) and the amount becomes money owed to the supplier. */
export const purchases = {
  async list() {
    const [ps, ss] = await Promise.all([Purchase.find().sort({ date: -1, createdAt: -1 }), Supplier.find()]);
    const names = new Map(ss.map((s: any) => [String(s._id), s.name]));
    return ps.map((p: any) => view(p, names.get(p.supplierId)));
  },
  async get(id: string) {
    const p = await Purchase.findById(id);
    if (!p) fail("Purchase not found.", 404);
    const s = await Supplier.findById(p!.supplierId);
    return { ...view(p, s?.name), supplier: s ? { id: String(s._id), name: s.name, phone: s.phone } : null };
  },
  async create(v: { supplierId: string; date: string; notes?: string; items: Line[]; paid?: { amount: number; method: string } }, actor: Actor) {
    const supplier = await Supplier.findById(v.supplierId);
    if (!supplier) fail("Choose a supplier.");
    if (!v.items.length) fail("Add at least one item.");
    const date = new Date(v.date);
    if (isNaN(+date)) fail("Choose a valid date.");
    const settings = await getSettings();
    for (const l of v.items) {
      if (!l.itemId && !l.newItem) fail("Choose a stock item or add a new one for every line.");
      if (l.newItem && !settings.units.includes(l.newItem.unit)) fail("Choose a unit from the list in Settings.");
    }
    const photos = await Promise.all(v.items.map((l) => saveImage(l.photo))); // saved before the transaction, so a retry can't store a photo twice
    const year = new Date().getFullYear();
    return tx(async (session) => {
      const no = `PUR-${year}-${pad(await nextSeq(`purchase:${year}`, session))}`;
      const lines: any[] = [];
      const qtyByItem = new Map<string, number>();
      for (const [i, l] of v.items.entries()) {
        let item: any;
        if (l.itemId) {
          item = await StockItem.findById(l.itemId).session(session);
          if (!item) fail("A stock item on this purchase no longer exists.", 404);
          item.purchaseRate = l.rate;                 // the latest buying price
          if (photos[i] && !item.photo) item.photo = photos[i]; // keep an existing photo, add one if the item had none
          await item.save({ session });
        } else {
          const n = l.newItem!;
          const code = (n.code?.trim() || `ITM-${pad(await nextSeq("itemcode", session))}`);
          if (await StockItem.exists({ codeKey: code.toLowerCase() }).session(session)) fail(`The item code ${code} is already used.`, 409);
          [item] = await StockItem.create([{ code, codeKey: code.toLowerCase(), name: n.name.trim(), category: n.category, qty: 0, unit: n.unit, min: 0, purchaseRate: l.rate, sellingRate: n.sellingRate ?? 0, notes: n.notes || undefined, photo: photos[i], createdAt: new Date() }], { session });
        }
        const id = String(item._id);
        qtyByItem.set(id, r2((qtyByItem.get(id) ?? 0) + l.qty));
        lines.push({ id: uid(), itemId: id, name: item.name, code: item.code, unit: item.unit, qty: l.qty, rate: l.rate, total: r2(l.qty * l.rate), photo: photos[i] ?? item.photo });
      }
      const total = r2(sum(lines.map((l) => l.total)));
      const [p] = await Purchase.create([{ no, supplierId: v.supplierId, date, status: "confirmed", items: lines, total, payments: [], notes: v.notes || undefined, createdBy: actor.name, createdAt: new Date() }], { session });
      for (const [itemId, q] of qtyByItem) await applyMovement(session, itemId, "purchase", q, "purchase", String(p._id), { note: no, by: actor.name });
      const [led] = await Ledger.create([{ supplierId: v.supplierId, stageId: `purchase:${p._id}`, stage: "Purchase", kind: "purchase", purchaseId: String(p._id), designNo: no, date, qty: r2(sum(lines.map((l) => l.qty))), amount: total, status: "active", notes: v.notes || undefined }], { session });
      if (v.paid && v.paid.amount > 0) {
        if (v.paid.amount > total + 0.005) fail("The amount paid is more than the purchase total.");
        await payOn(session, p, led, supplier, { amount: v.paid.amount, date: v.date, method: v.paid.method }, actor);
        await p.save({ session });
      }
      await act(actor, `Purchase ${no} from ${supplier.name}: ${lines.length} item${lines.length === 1 ? "" : "s"}, ${total}`);
      return view(p, supplier.name);
    });
  },
  async addPayment(id: string, v: { amount: number; date: string; method: string; note?: string }, actor: Actor) {
    return tx(async (session) => {
      const p = await Purchase.findById(id).session(session);
      if (!p) fail("Purchase not found.", 404);
      if (p!.status !== "confirmed") fail("Payments can only be added to a confirmed purchase.");
      const out = r2(p!.total - paidOf(p));
      if (!(v.amount > 0)) fail("Enter a payment amount greater than zero.");
      if (v.amount > out + 0.005) fail(`The amount is more than what is still due (${out}).`);
      const [supplier, led] = await Promise.all([Supplier.findById(p!.supplierId).session(session), Ledger.findOne({ stageId: `purchase:${p!._id}` }).session(session)]);
      await payOn(session, p, led, supplier, v, actor);
      await p!.save({ session }); await act(actor, `Paid ${v.amount} on ${p!.no}`);
    });
  },
  /** Change date, note, quantities or rates. Lines left out are removed. Stock moves by the difference. */
  async update(id: string, v: { date: string; notes?: string; items: { id: string; qty: number; rate: number }[] }, actor: Actor) {
    const date = new Date(v.date);
    if (isNaN(+date)) fail("Choose a valid date.");
    const stamp = `${id}:${uid()}`;
    return tx(async (session) => {
      const p = await Purchase.findById(id).session(session);
      if (!p) fail("Purchase not found.", 404);
      if (p!.status !== "confirmed") fail("A cancelled purchase can't be edited.");
      const want = new Map(v.items.map((x) => [x.id, x]));
      const diff = new Map<string, number>();
      for (const l of p!.items) diff.set(l.itemId, r2((diff.get(l.itemId) ?? 0) - l.qty));
      const lines = p!.items.filter((l: any) => want.has(l.id)).map((l: any) => { const n = want.get(l.id)!; return { ...(l.toObject?.() ?? l), qty: n.qty, rate: n.rate, total: r2(n.qty * n.rate) }; });
      if (!lines.length) fail("Keep at least one item, or delete the purchase.");
      for (const l of lines) diff.set(l.itemId, r2((diff.get(l.itemId) ?? 0) + l.qty));
      const total = r2(sum(lines.map((l: any) => l.total)));
      if (total + 0.005 < paidOf(p)) fail("The new total is less than what is already paid.");
      for (const [itemId, q] of diff) if (q) await applyMovement(session, itemId, q > 0 ? "purchase" : "purchase_cancel", q, "purchase-edit", stamp, { note: p!.no, by: actor.name });
      Object.assign(p!, { date, notes: v.notes || undefined, items: lines, total });
      await p!.save({ session });
      await Ledger.updateOne({ stageId: `purchase:${id}` }, { $set: { date, amount: total, qty: r2(sum(lines.map((l: any) => l.qty))) } }, { session });
      await act(actor, `Edited purchase ${p!.no}`);
    });
  },
  /** Removes a purchase completely, with its stock, its amount owed and its payments. */
  async remove(id: string, actor: Actor) {
    return tx(async (session) => {
      const p = await Purchase.findById(id).session(session);
      if (!p) fail("Purchase not found.", 404);
      if (p!.status === "confirmed") {
        const by = new Map<string, number>();
        for (const l of p!.items) by.set(l.itemId, r2((by.get(l.itemId) ?? 0) + l.qty));
        for (const [itemId, q] of by) await applyMovement(session, itemId, "purchase_cancel", -q, "purchase-delete", id, { note: p!.no, by: actor.name });
      }
      const pays = p!.payments.map((x: any) => x.id);
      await CashEntry.deleteMany({ source: "supplier-payment", sourceId: { $in: pays } }, { session });
      await SupplierPayment.deleteMany({ _id: { $in: pays } }, { session });
      const led = await Ledger.findOne({ stageId: `purchase:${id}` }).session(session);
      if (led) { await SupplierPayment.updateMany({ ledgerId: String(led._id) }, { $unset: { ledgerId: 1 } }, { session }); await led.deleteOne({ session }); }
      await p!.deleteOne({ session }); await act(actor, `Deleted purchase ${p!.no}`);
    });
  },
  /** Undo a purchase: the goods leave stock again and the amount owed to the supplier is reversed. Only possible while nothing has been paid. */
  async cancel(id: string, actor: Actor) {
    return tx(async (session) => {
      const p = await Purchase.findById(id).session(session);
      if (!p) fail("Purchase not found.", 404);
      if (p!.status === "cancelled") return;
      if (p!.payments.length) fail("Payments were made on this purchase, so it can't be cancelled.");
      const by = new Map<string, number>();
      for (const l of p!.items) by.set(l.itemId, r2((by.get(l.itemId) ?? 0) + l.qty));
      for (const [itemId, q] of by) await applyMovement(session, itemId, "purchase_cancel", -q, "purchase-cancel", String(p!._id), { note: p!.no, by: actor.name });
      await Ledger.updateOne({ stageId: `purchase:${p!._id}` }, { $set: { status: "cancelled" } }, { session });
      p!.status = "cancelled"; p!.cancelledAt = new Date();
      await p!.save({ session }); await act(actor, `Cancelled purchase ${p!.no}`);
    });
  },
};

async function payOn(session: any, p: any, led: any, supplier: any, v: { amount: number; date: string; method: string; note?: string }, actor: Actor) {
  const when = new Date(v.date);
  const [pay] = await SupplierPayment.create([{ supplierId: p.supplierId, amount: r2(v.amount), date: when, method: v.method, note: v.note || p.no, ledgerId: led ? String(led._id) : undefined }], { session });
  p.payments.push({ id: String(pay._id), amount: r2(v.amount), date: when, method: v.method, note: v.note || undefined });
  await postCash(session, { date: when, type: "out", amount: v.amount, mode: v.method, party: supplier?.name, partyId: p.supplierId, partyType: "supplier", note: `Purchase ${p.no}`, source: "supplier-payment", sourceId: String(pay._id), by: actor.name });
}
