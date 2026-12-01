import "./env.js";
import mongoose from "mongoose";
import { TEST_URI } from "./env.js";
import { setRulesCache } from "../src/access.js";
import { setTestBranch } from "../src/context.js";
import { Branch, Customer } from "../src/models.js";
import { invoices, stock } from "../src/services/inventory.js";
import type { Actor } from "../src/http.js";

/** Safety: tests wipe their database, so refuse anything that is not clearly a test database. */
const dbName = new URL(TEST_URI.replace("mongodb://", "http://")).pathname.slice(1);
if (!dbName.endsWith("_test")) throw new Error(`Refusing to run: test database name must end with "_test" (got "${dbName}").`);

/** True only when a replica-set MongoDB is reachable (transactions need one). Otherwise DB tests are skipped with a clear note. */
export const dbReady: boolean = await (async () => {
  try {
    mongoose.set("strictQuery", true);
    await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 3000 });
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (!hello.setName) throw new Error("MongoDB is running but is not a replica set");
    return true;
  } catch (e: any) {
    console.warn(`\n[tests] Database tests skipped: ${e.message}\n[tests] Start MongoDB with 'docker compose up -d' and run again.\n`);
    return false;
  }
})();

/** Wipes the test database and rebuilds every index (the unique indexes are part of what we test). */
export async function resetDb() {
  await mongoose.connection.dropDatabase();
  setRulesCache(null);
  for (const m of Object.values(mongoose.models)) { await m.createCollection().catch(() => {}); await m.syncIndexes(); }
  // Direct service calls in tests (outside a web request) work inside this branch.
  const b = await Branch.create({ name: "Test Branch", nameKey: "test branch", code: "TEST", active: true, createdAt: new Date() });
  setTestBranch(String(b._id));
  return String(b._id);
}
export async function closeDb() { await mongoose.disconnect(); }

export const actor = (role: Actor["role"] = "Super Admin", name = role): Actor => ({ id: `u-${name}`, name, email: `${name.replace(/\s/g, "").toLowerCase()}@test.local`, role });

export async function makeCustomer(name = "Test Customer") {
  return String((await Customer.create({ name, phone: "9999999999", createdAt: new Date() }))._id);
}
let n = 0;
export async function makeItem(qty: number, over: Record<string, any> = {}) {
  n += 1;
  const it: any = await stock.create({ code: `T-${n}-${Date.now()}`, name: `Item ${n}`, category: "Finished Goods", unit: "pcs", min: 0, purchaseRate: 50, sellingRate: 100, openingQty: qty, ...over }, actor());
  return String(it.id ?? it._id);
}
export async function makeInvoice(customerId: string, lines: { itemId: string; qty: number; rate?: number; taxId?: string }[]) {
  return invoices.create({ customerId, date: new Date().toISOString(), items: lines.map((l) => ({ discount: 0, rate: 100, ...l })) }, actor());
}
export const qtyOf = async (itemId: string) => (await (await import("../src/models.js")).StockItem.findById(itemId))!.qty as number;
export const movementsOf = async (itemId: string, type?: string) => (await import("../src/models.js")).StockMovement.find(type ? { itemId, type } : { itemId });
