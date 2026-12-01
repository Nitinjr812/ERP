import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { closeDb, dbReady, makeCustomer, makeInvoice, makeItem, resetDb, actor } from "./helpers.js";
import { backupTo, restoreFrom } from "../src/backup.js";
import { seed } from "../src/seed.js";
import { invoices } from "../src/services/inventory.js";
import { saveImage } from "../src/storage.js";
import { Customer, FileDoc, StockMovement } from "../src/models.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const skip = !dbReady;
let dir = "";
before(async () => { if (skip) return; await resetDb(); await seed("boss@test.local", "Secret123", "Boss"); dir = fs.mkdtempSync(path.join(os.tmpdir(), "erp-bk-")); });
after(async () => { await closeDb(); });

test("backup, wipe, restore: same records, same dates, photos byte-for-byte, unique rules still enforced", { skip }, async () => {
  const cust = await makeCustomer("Backup Customer");
  const item = await makeItem(20);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 5 }]);
  await invoices.confirm(inv.id, undefined, actor("Accountant"));
  const photoUrl = (await saveImage(PNG))!; // photos are database records, so they travel with the backup
  assert.match(photoUrl, /^\/api\/files\/[\w-]+\.png$/);

  const before = JSON.stringify(await Customer.findById(cust).lean());
  const counts: Record<string, number> = {};
  for (const m of Object.values(mongoose.models)) counts[m.collection.name] = await mongoose.connection.db!.collection(m.collection.name).countDocuments(); // raw: counts every branch
  const b = await backupTo(path.join(dir, "b1"));
  assert.ok(b.counts.invoices >= 1 && b.counts.files >= 1);

  // disaster
  await mongoose.connection.dropDatabase();
  assert.equal(await Customer.countDocuments(), 0);

  await restoreFrom(path.join(dir, "b1"));
  for (const m of Object.values(mongoose.models)) assert.equal(await mongoose.connection.db!.collection(m.collection.name).countDocuments(), counts[m.collection.name], m.collection.name);
  assert.equal(JSON.stringify(await Customer.findById(cust).lean()), before);
  const photo = await FileDoc.findById(photoUrl.split("/").pop());
  assert.equal(photo.contentType, "image/png");
  assert.equal(Buffer.from(PNG.split(",")[1], "base64").equals(photo.data), true); // byte for byte
  const mv = (await StockMovement.findOne({ sourceType: "invoice" }).lean())!;
  await assert.rejects(StockMovement.create({ ...mv, _id: new mongoose.Types.ObjectId() }), (e: any) => e.code === 11000);
  assert.equal((await invoices.get(inv.id)).status, "confirmed");
});
test("restore refuses to mix into a database that already has data", { skip }, async () => {
  await assert.rejects(restoreFrom(path.join(dir, "b1")), /already has data/);
  await restoreFrom(path.join(dir, "b1"), { replace: true });
  assert.ok((await Customer.countDocuments()) >= 1);
});
test("restore refuses a folder that is not a backup", { skip }, async () => {
  await assert.rejects(restoreFrom(os.tmpdir()), /not a backup folder/);
});
