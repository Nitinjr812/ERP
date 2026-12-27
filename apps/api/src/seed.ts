// Creates the first Super Admin, the first branch and the starting configuration. Safe to run more than once, and run it
// again after every update: it also upgrades older data (puts it in the first branch) and refreshes the database indexes.
// No fake business data.
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { config } from "./config.js";
import { runUnscoped } from "./context.js";
import { connectDb } from "./db.js";
import { Branch, CashEntry, Category, Counter, Customer, Invoice, Setting, Supplier, SupplierPayment, User } from "./models.js";
import { DEFAULT_RULES } from "./access.js";
import { DEFAULT_SETTINGS, STOCK_CATEGORIES, SUPPLIER_CATEGORIES } from "./defaults.js";

const BRANCH_MODELS = ["Customer", "Supplier", "SupplierPayment", "Ledger", "Design", "StockItem", "StockMovement", "Invoice", "Activity", "File", "Employee", "Attendance", "Purchase", "CashEntry"];

/** Data saved before branches existed belongs to the first branch. */
async function adoptOldData(branchId: string) {
  for (const name of BRANCH_MODELS) {
    const r = await mongoose.model(name).collection.updateMany({ branchId: { $exists: false } }, { $set: { branchId } });
    if (r.modifiedCount) console.log(`  ${name}: ${r.modifiedCount} older records moved into the first branch`);
  }
  await User.collection.updateMany({ role: { $ne: "Super Admin" }, branchId: { $exists: false } }, { $set: { branchId } });
  // Counters used to be shared; each branch now has its own design and invoice numbers.
  const oldDesign = await Counter.findById("design");
  if (oldDesign) {
    if (oldDesign.seq > 1000 && !(await Counter.exists({ _id: `${branchId}:design` }))) await Counter.create({ _id: `${branchId}:design`, seq: oldDesign.seq - 1000 });
    await Counter.deleteOne({ _id: "design" });
  }
  for (const c of await Counter.find({ _id: /^invoice:/ })) {
    if (!(await Counter.exists({ _id: `${branchId}:${c._id}` }))) await Counter.create({ _id: `${branchId}:${c._id}`, seq: c.seq });
    await Counter.deleteOne({ _id: c._id });
  }
}

/** Payments made before the cash book existed get their cash book entries. Safe to repeat: a payment is only ever posted once. */
async function backfillCashbook() {
  const customers = new Map((await Customer.find()).map((c: any) => [String(c._id), c.name]));
  const suppliers = new Map((await Supplier.find()).map((s: any) => [String(s._id), s.name]));
  let added = 0;
  const post = async (e: any) => {
    const r = await CashEntry.updateOne({ branchId: e.branchId, source: e.source, sourceId: e.sourceId }, { $setOnInsert: { ...e, createdAt: new Date(), createdBy: "earlier payment" } }, { upsert: true });
    if (r.upsertedCount) added++;
  };
  for (const inv of await Invoice.find({ status: { $ne: "draft" } })) {
    for (const p of inv.payments) await post({ branchId: inv.branchId, date: p.date, type: "in", amount: p.amount, mode: p.method, party: customers.get(inv.customerId), partyId: inv.customerId, partyType: "customer", note: `Bill ${inv.no}`, source: "invoice-payment", sourceId: p.id });
  }
  for (const p of await SupplierPayment.find()) await post({ branchId: p.branchId, date: p.date, type: "out", amount: p.amount, mode: p.method || "Cash", party: suppliers.get(p.supplierId), partyId: p.supplierId, partyType: "supplier", note: p.note || "Supplier payment", source: "supplier-payment", sourceId: String(p._id) });
  if (added) console.log(`  Cash book: ${added} earlier payments added`);
}

export async function seed(email?: string, pw?: string, adminName = config.SEED_ADMIN_NAME) {
  if (!email || !pw) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in apps/api/.env first.");
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error("SEED_ADMIN_PASSWORD needs 8+ characters with a letter and a number.");
  await runUnscoped(async () => {
    let first = await Branch.findOne().sort({ createdAt: 1 });
    if (!first) {
      first = await Branch.create({ name: "Main Branch", nameKey: "main branch", code: "MAIN", active: true, createdAt: new Date() });
      console.log("Created the first branch: Main Branch (rename it in the app under Branches)");
    }
    if (!(await User.exists({ email: email.toLowerCase() }))) {
      await User.create({ name: adminName, email: email.toLowerCase(), passwordHash: await bcrypt.hash(pw, 10), role: "Super Admin", active: true, createdAt: new Date() });
      console.log(`Created Super Admin ${email}`);
    } else console.log("Super Admin already exists, left unchanged.");
    await adoptOldData(String(first._id));
    await backfillCashbook();
    if (!(await Setting.exists({ _id: "main" }))) await Setting.create({ _id: "main", data: DEFAULT_SETTINGS });
    if (!(await Setting.exists({ _id: "access" }))) await Setting.create({ _id: "access", data: DEFAULT_RULES });
    for (const [kind, names] of [["supplier", SUPPLIER_CATEGORIES], ["stock", STOCK_CATEGORIES]] as const) {
      for (const name of names) await Category.updateOne({ kind, key: name.toLowerCase() }, { $setOnInsert: { kind, name, key: name.toLowerCase() } }, { upsert: true });
    }
    for (const m of Object.values(mongoose.models)) { await m.createCollection().catch(() => {}); await m.syncIndexes(); } // drops indexes from older versions, builds the per-branch ones
  });
  console.log("Seed complete.");
}
// Runs only when started as `npm run seed`, not when imported by the tests.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("/seed.ts")) {
  connectDb().then(() => seed(config.SEED_ADMIN_EMAIL, config.SEED_ADMIN_PASSWORD)).then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
}
