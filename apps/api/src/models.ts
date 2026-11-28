import { Schema, model, type SchemaDefinition } from "mongoose";

const toJSON = { transform: (_d: any, r: any) => { if (r._id !== undefined) { r.id = String(r._id); delete r._id; } return r; } };
const sch = (def: SchemaDefinition) => new Schema<any>(def, { versionKey: false, toJSON });
const sub = (def: SchemaDefinition) => new Schema<any>(def, { _id: false, id: false, versionKey: false });

const Stage = sub({ id: String, name: String, order: Number, custom: Boolean, required: Boolean, final: Boolean, status: String, supplierId: String, qty: Number, rate: Number, amount: Number, startDate: Date, completedDate: Date, notes: String, updatedBy: String, updatedAt: Date });
const Hist = sub({ id: String, at: Date, by: String, text: String });
const InvItem = sub({ id: String, itemId: String, name: String, code: String, unit: String, qty: Number, rate: Number, discount: Number, taxId: String, taxName: String, taxRate: Number, taxInclusive: Boolean, gross: Number, discountAmt: Number, taxable: Number, tax: Number, total: Number });
const Pay = sub({ id: String, amount: Number, date: Date, method: String, note: String });
const RetLine = sub({ itemId: String, name: String, qty: Number, value: Number });
const Ret = sub({ id: String, date: Date, by: String, note: String, lines: [RetLine], value: Number });

export const User = model<any>("User", sch({ name: String, email: { type: String, unique: true, lowercase: true }, passwordHash: String, role: String, active: Boolean, createdAt: Date, resetHash: String, resetExpires: Date }));
export const Customer = model<any>("Customer", sch({ name: String, phone: String, altPhone: String, city: String, address: String, business: String, notes: String, createdAt: Date }));
export const Supplier = model<any>("Supplier", sch({ name: String, category: String, phone: String, address: String, photo: String, notes: String, createdAt: Date }));
const cat = sch({ kind: String, name: String, key: String });
cat.index({ kind: 1, key: 1 }, { unique: true });
export const Category = model<any>("Category", cat);

export const Design = model<any>("Design", sch({ no: { type: String, unique: true }, name: String, description: String, photos: [String], status: String, qty: Number, finalQty: Number, achievedAt: Date, stages: [Stage], history: [Hist], createdAt: Date, createdBy: String }));

const led = sch({ supplierId: { type: String, index: true }, designId: String, designNo: String, stageId: { type: String, unique: true }, stage: String, date: Date, qty: Number, rate: Number, amount: Number, status: String, notes: String });
export const Ledger = model<any>("Ledger", led);
export const SupplierPayment = model<any>("SupplierPayment", sch({ supplierId: { type: String, index: true }, amount: Number, date: Date, note: String, ledgerId: String }));

export const StockItem = model<any>("StockItem", sch({ code: String, codeKey: { type: String, unique: true }, name: String, category: String, qty: Number, unit: String, min: Number, purchaseRate: Number, sellingRate: Number, designNo: String, photo: String, notes: String, createdAt: Date }));
const mv = sch({ itemId: String, type: String, qty: Number, date: Date, by: String, sourceType: String, sourceId: String, note: String, balanceAfter: Number });
mv.index({ itemId: 1, type: 1, sourceType: 1, sourceId: 1 }, { unique: true }); // a source can only apply to an item once
mv.index({ date: -1 });
export const StockMovement = model<any>("StockMovement", mv);

export const Invoice = model<any>("Invoice", sch({ no: { type: String, unique: true }, customerId: { type: String, index: true }, date: Date, status: { type: String, index: true }, items: [InvItem], subtotal: Number, discountTotal: Number, taxTotal: Number, total: Number, payments: [Pay], returns: [Ret], notes: String, createdBy: String, confirmedAt: Date, cancelledAt: Date, override: sub({ by: String, reason: String }) }));

export const Counter = model<any>("Counter", new Schema<any>({ _id: String, seq: Number }, { versionKey: false }));
export const Setting = model<any>("Setting", new Schema<any>({ _id: String, data: Schema.Types.Mixed }, { versionKey: false }));
export const FileDoc = model<any>("File", new Schema<any>({ _id: String, contentType: String, size: Number, data: Buffer, createdAt: Date }, { versionKey: false })); // uploaded photos, stored in the database so they work on any host and are included in backups
export const Activity = model<any>("Activity", sch({ user: String, text: String, at: { type: Date, index: true } }));

export async function nextSeq(key: string, session?: any) {
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true, session });
  return c.seq as number;
}
