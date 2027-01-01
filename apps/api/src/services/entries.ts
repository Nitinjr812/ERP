import crypto from "node:crypto";
import { Activity, Attendance, CashEntry, Design, Ledger, Purchase, Supplier, SupplierPayment } from "../models.js";
import { tx } from "../db.js";
import { r2, sum } from "../calc.js";
import { fail, type Actor } from "../http.js";
import { act } from "./admin.js";
import { postCash } from "./cashbook.js";

export interface EntryInput { amount: number; date: string; note?: string; method?: string; cash?: boolean }
const day = (s: string) => { const d = new Date(s); if (isNaN(+d)) fail("Choose a valid date."); return d; };

/** Khata-style entries on a supplier. "Gave" is a payment; "got" (goods, work or money received) raises what we owe. */
export const entries = {
  async addGot(supplierId: string, v: EntryInput, actor: Actor) {
    const date = day(v.date);
    return tx(async (session) => {
      const s = await Supplier.findById(supplierId).session(session);
      if (!s) fail("Supplier not found.", 404);
      const [l] = await Ledger.create([{ supplierId, stageId: `manual:${crypto.randomUUID()}`, stage: "You got", kind: "manual", designNo: "Entry", date, amount: r2(v.amount), status: "active", notes: v.note || undefined }], { session });
      if (v.cash) await postCash(session, { date, type: "in", amount: v.amount, mode: v.method, party: s!.name, partyId: supplierId, partyType: "supplier", note: v.note || "Received from supplier", source: "supplier-received", sourceId: String(l._id), by: actor.name });
      await act(actor, `You got ${v.amount} from ${s!.name}`);
    });
  },
  async editGot(id: string, v: EntryInput, actor: Actor) {
    const date = day(v.date);
    return tx(async (session) => {
      const l = await Ledger.findOne({ _id: id, kind: "manual" }).session(session);
      if (!l) fail("Entry not found.", 404);
      const linked = await SupplierPayment.find({ ledgerId: id }).session(session);
      if (v.amount + 0.005 < sum(linked.map((p: any) => p.amount))) fail("The amount is less than what is already paid on this entry.");
      Object.assign(l!, { amount: r2(v.amount), date, notes: v.note || undefined });
      await l!.save({ session });
      await CashEntry.updateOne({ source: "supplier-received", sourceId: id }, { $set: { amount: r2(v.amount), date, ...(v.note ? { note: v.note } : {}) } }, { session });
      await act(actor, `Edited a supplier entry to ${v.amount}`);
    });
  },
  async removeGot(id: string, actor: Actor) {
    return tx(async (session) => {
      const l = await Ledger.findOne({ _id: id, kind: "manual" }).session(session);
      if (!l) fail("Entry not found.", 404);
      await SupplierPayment.updateMany({ ledgerId: id }, { $unset: { ledgerId: 1 } }, { session });
      await CashEntry.deleteOne({ source: "supplier-received", sourceId: id }, { session });
      await l!.deleteOne({ session });
      await act(actor, `Deleted a supplier entry of ${l!.amount}`);
    });
  },
  async editPayment(id: string, v: EntryInput, actor: Actor) {
    const date = day(v.date);
    return tx(async (session) => {
      const p = await SupplierPayment.findById(id).session(session);
      if (!p) fail("Payment not found.", 404);
      if (p!.ledgerId) {
        const l = await Ledger.findById(p!.ledgerId).session(session);
        const others = await SupplierPayment.find({ ledgerId: p!.ledgerId, _id: { $ne: p!._id } }).session(session);
        if (l && v.amount + sum(others.map((x: any) => x.amount)) > l.amount + 0.005) fail("The amount is more than what is due on that entry.");
      }
      const pur = await Purchase.findOne({ "payments.id": id }).session(session);
      if (pur) { // the same payment is also listed on its purchase bill
        pur.payments = pur.payments.map((x: any) => (x.id === id ? { id, amount: r2(v.amount), date, method: v.method || x.method, note: v.note || undefined } : x));
        await pur.save({ session });
      }
      Object.assign(p!, { amount: r2(v.amount), date, method: v.method || p!.method, note: v.note || undefined });
      await p!.save({ session });
      await CashEntry.updateOne({ source: "supplier-payment", sourceId: id }, { $set: { amount: r2(v.amount), date, mode: p!.method || "Cash" } }, { session });
      await act(actor, `Edited a supplier payment to ${v.amount}`);
    });
  },
  async removePayment(id: string, actor: Actor) {
    return tx(async (session) => {
      const p = await SupplierPayment.findById(id).session(session);
      if (!p) fail("Payment not found.", 404);
      await dropPayments(session, [p]);
      await act(actor, `Deleted a supplier payment of ${p!.amount}`);
    });
  },
};

async function dropPayments(session: any, pays: any[]) {
  const ids = pays.map((p) => String(p._id));
  for (const pur of await Purchase.find({ "payments.id": { $in: ids } }).session(session)) {
    pur.payments = pur.payments.filter((x: any) => !ids.includes(x.id));
    await pur.save({ session });
  }
  await CashEntry.deleteMany({ source: "supplier-payment", sourceId: { $in: ids } }, { session });
  await SupplierPayment.deleteMany({ _id: { $in: ids } }, { session });
}

export type CleanWhat = "cashbook" | "supplier" | "attendance" | "activity" | "design";
/** Deletes old records of one kind between two days (current branch only). Bills, purchases and stock are left alone because balances depend on them.
 * Deleting designs removes only the design book records: supplier amounts and stock stay as they are. */
export async function cleanup(v: { what: CleanWhat; from: string; to: string; dryRun: boolean }, actor: Actor) {
  if (actor.role !== "Super Admin") fail("Only a Super Admin can delete data.", 403);
  const range = { $gte: day(`${v.from}T00:00:00+05:30`), $lte: day(`${v.to}T23:59:59.999+05:30`) };
  if (v.from > v.to) fail("The start date is after the end date.");
  return tx(async (session) => {
    let count = 0;
    if (v.what === "cashbook") {
      const q = { source: "manual", date: range };
      count = await CashEntry.countDocuments(q).session(session);
      if (!v.dryRun) await CashEntry.deleteMany(q, { session });
    } else if (v.what === "attendance") {
      const q = { date: { $gte: v.from, $lte: v.to } };
      count = await Attendance.countDocuments(q).session(session);
      if (!v.dryRun) await Attendance.deleteMany(q, { session });
    } else if (v.what === "design") {
      const q = { createdAt: range };
      count = await Design.countDocuments(q).session(session);
      if (!v.dryRun) await Design.deleteMany(q, { session });
    } else if (v.what === "activity") {
      const q = { at: range };
      count = await Activity.countDocuments(q).session(session);
      if (!v.dryRun) await Activity.deleteMany(q, { session });
    } else {
      const pays = await SupplierPayment.find({ date: range }).session(session);
      const got = await Ledger.find({ kind: "manual", date: range }).session(session);
      count = pays.length + got.length;
      if (!v.dryRun) {
        await dropPayments(session, pays);
        const ids = got.map((l: any) => String(l._id));
        await SupplierPayment.updateMany({ ledgerId: { $in: ids } }, { $unset: { ledgerId: 1 } }, { session });
        await CashEntry.deleteMany({ source: "supplier-received", sourceId: { $in: ids } }, { session });
        await Ledger.deleteMany({ _id: { $in: ids } }, { session });
      }
    }
    if (!v.dryRun) await act(actor, `Deleted ${count} ${v.what} records dated ${v.from} to ${v.to}`);
    return { count };
  });
}
