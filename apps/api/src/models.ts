import { Schema, model, type SchemaDefinition } from "mongoose";
import { currentBranch } from "./context.js";
import { tenant } from "./tenant.js";

const toJSON = { transform: (_d: any, r: any) => { if (r._id !== undefined) { r.id = String(r._id); delete r._id; } return r; } };
const sch = (def: SchemaDefinition) => new Schema<any>(def, { versionKey: false, toJSON });
/** A collection that belongs to one branch: every query is limited to the current branch automatically. */
const tsch = (def: SchemaDefinition) => { const s = sch(def); s.plugin(tenant); return s; };
const sub = (def: SchemaDefinition) => new Schema<any>(def, { _id: false, id: false, versionKey: false });

const Mat = sub({ itemId: String, name: String, unit: String, qty: Number });
const Stage = sub({ photos: [String], materials: [Mat], matRev: Number, id: String, name: String, order: Number, custom: Boolean, required: Boolean, final: Boolean, status: String, supplierId: String, qty: Number, rate: Number, amount: Number, startDate: Date, completedDate: Date, notes: String, updatedBy: String, updatedAt: Date });
const Hist = sub({ id: String, at: Date, by: String, text: String });
const InvItem = sub({ photo: String, id: String, itemId: String, name: String, code: String, unit: String, qty: Number, rate: Number, discount: Number, taxId: String, taxName: String, taxRate: Number, taxInclusive: Boolean, gross: Number, discountAmt: Number, taxable: Number, tax: Number, total: Number });
const Pay = sub({ id: String, amount: Number, date: Date, method: String, note: String });
const RetLine = sub({ itemId: String, name: String, qty: Number, value: Number });
const Ret = sub({ id: String, date: Date, by: String, note: String, lines: [RetLine], value: Number });

export const Branch = model<any>("Branch", sch({ name: String, nameKey: { type: String, unique: true }, code: { type: String, unique: true }, city: String, address: String, phone: String, active: Boolean, createdAt: Date }));
export const User = model<any>("User", sch({ name: String, email: { type: String, unique: true, sparse: true, lowercase: true }, username: { type: String, unique: true, sparse: true, lowercase: true }, branchId: String, passwordHash: String, role: String, active: Boolean, createdAt: Date, resetHash: String, resetExpires: Date }));
export const Customer = model<any>("Customer", tsch({ name: String, phone: String, altPhone: String, city: String, address: String, business: String, notes: String, createdAt: Date }));
export const Supplier = model<any>("Supplier", tsch({ name: String, category: String, phone: String, address: String, photo: String, notes: String, createdAt: Date }));
const cat = sch({ kind: String, name: String, key: String });
cat.index({ kind: 1, key: 1 }, { unique: true });
export const Category = model<any>("Category", cat);

const des = tsch({ no: String, name: String, description: String, photos: [String], status: String, qty: Number, finalQty: Number, achievedAt: Date, stages: [Stage], history: [Hist], createdAt: Date, createdBy: String });
des.index({ branchId: 1, no: 1 }, { unique: true });
export const Design = model<any>("Design", des);

const led = tsch({ supplierId: { type: String, index: true }, designId: String, designNo: String, stageId: { type: String, unique: true }, stage: String, kind: String, purchaseId: String, date: Date, qty: Number, rate: Number, amount: Number, status: String, notes: String });
export const Ledger = model<any>("Ledger", led);
export const SupplierPayment = model<any>("SupplierPayment", tsch({ supplierId: { type: String, index: true }, amount: Number, date: Date, method: String, note: String, ledgerId: String }));

const itm = tsch({ code: String, codeKey: String, name: String, category: String, qty: Number, unit: String, min: Number, purchaseRate: Number, sellingRate: Number, designNo: String, photo: String, notes: String, createdAt: Date });
itm.index({ branchId: 1, codeKey: 1 }, { unique: true });
export const StockItem = model<any>("StockItem", itm);
const mv = tsch({ itemId: String, type: String, qty: Number, date: Date, by: String, sourceType: String, sourceId: String, note: String, balanceAfter: Number });
mv.index({ itemId: 1, type: 1, sourceType: 1, sourceId: 1 }, { unique: true }); // a source can only apply to an item once
mv.index({ date: -1 });
export const StockMovement = model<any>("StockMovement", mv);

const invc = tsch({ no: String, customerId: { type: String, index: true }, date: Date, status: { type: String, index: true }, items: [InvItem], subtotal: Number, discountTotal: Number, taxTotal: Number, total: Number, payments: [Pay], returns: [Ret], notes: String, createdBy: String, confirmedAt: Date, cancelledAt: Date, override: sub({ by: String, reason: String }) });
invc.index({ branchId: 1, no: 1 }, { unique: true });
export const Invoice = model<any>("Invoice", invc);

const PItem = sub({ id: String, itemId: String, name: String, code: String, unit: String, qty: Number, rate: Number, total: Number, photo: String });
const pur = tsch({ no: String, supplierId: { type: String, index: true }, date: Date, status: String, items: [PItem], total: Number, payments: [Pay], notes: String, createdBy: String, createdAt: Date, cancelledAt: Date });
pur.index({ branchId: 1, no: 1 }, { unique: true });
export const Purchase = model<any>("Purchase", pur);

/** Cash book: money in and out. Payments on bills, purchases and supplier work post here by themselves; other entries are typed in. */
const cash = tsch({ date: Date, type: String, amount: Number, mode: String, party: String, partyId: String, partyType: String, note: String, source: String, sourceId: String, createdBy: String, createdAt: Date });
cash.index({ branchId: 1, source: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { sourceId: { $type: "string" } } }); // a payment can only be posted once
cash.index({ branchId: 1, date: -1 });
export const CashEntry = model<any>("CashEntry", cash);

export const Counter = model<any>("Counter", new Schema<any>({ _id: String, seq: Number }, { versionKey: false }));
export const Setting = model<any>("Setting", new Schema<any>({ _id: String, data: Schema.Types.Mixed }, { versionKey: false }));
const fdoc = new Schema<any>({ _id: String, contentType: String, size: Number, data: Buffer, cloud: String, createdAt: Date }, { versionKey: false });
fdoc.plugin(tenant);
export const FileDoc = model<any>("File", fdoc); // uploaded photos, stored in the database so they work on any host and are included in backups
export const Activity = model<any>("Activity", tsch({ user: String, text: String, at: { type: Date, index: true } }));

export const Employee = model<any>("Employee", tsch({ name: String, phone: String, designation: String, joinDate: Date, notes: String, active: Boolean, userId: String, createdAt: Date }));
const att = tsch({ employeeId: String, date: String, status: String, inAt: Date, outAt: Date, note: String, markedBy: String, source: String, updatedAt: Date });
att.index({ branchId: 1, employeeId: 1, date: 1 }, { unique: true }); // one record per person per day
att.index({ branchId: 1, date: 1 });
export const Attendance = model<any>("Attendance", att);

/** Counters are kept per branch, so every branch has its own design numbers and invoice numbers. */
export async function nextSeq(key: string, session?: any) {
  const c = await Counter.findOneAndUpdate({ _id: `${currentBranch()}:${key}` }, { $inc: { seq: 1 } }, { upsert: true, new: true, session });
  return c.seq as number;
}
