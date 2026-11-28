import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { actor, closeDb, dbReady, movementsOf, qtyOf, resetDb } from "./helpers.js";
import { Ledger, StockItem, Supplier } from "../src/models.js";
import { designs } from "../src/services/designs.js";

const skip = !dbReady;
const U = actor("Manager");
let sup = "";
before(async () => { if (!skip) { await resetDb(); sup = String((await Supplier.create({ name: "Balaji Cutting Works", category: "Cutting", createdAt: new Date() }))._id); } });
after(async () => { await closeDb(); });

const newDesign = async (name = "Floral") => designs.create({ name, qty: 100 }, U);
const stageOf = (d: any, name: string) => d.stages.find((s: any) => s.name === name);
const save = (d: any, name: string, v: any = {}) => designs.saveStage(String(d.id), stageOf(d, name).id, { required: true, status: "In Progress", ...v }, U);
const reload = async (d: any) => designs.get(String(d.id));
/** Completes every required stage in order, like a user pressing "Mark complete" on each. */
async function completeAll(d: any) {
  const cur = await reload(d);
  for (const s of cur.stages.filter((x: any) => x.required && !x.final)) await designs.confirmStage(String(d.id), s.id, U);
}

test("design numbers come from a counter and never repeat, even in parallel", { skip }, async () => {
  const made = await Promise.all(Array.from({ length: 8 }, (_, i) => newDesign(`P${i}`)));
  assert.equal(new Set(made.map((d: any) => d.no)).size, 8);
});
test("a new design has 10 stages; Manual Work and Custom Work are optional", { skip }, async () => {
  const d = await newDesign();
  assert.equal(d.stages.length, 10);
  assert.deepEqual(d.stages.filter((s: any) => !s.required).map((s: any) => s.name), ["Manual Work", "Custom Work"]);
});
test("ledger: one entry per stage; editing updates it, never adds a second", { skip }, async () => {
  const d = await newDesign();
  const cutting = stageOf(d, "Cutting");
  await save(d, "Cutting", { supplierId: sup, qty: 100, rate: 5 });
  await save(d, "Cutting", { supplierId: sup, qty: 100, rate: 6 });
  await save(d, "Cutting", { supplierId: sup, qty: 120, rate: 6 });
  const rows = await Ledger.find({ stageId: cutting.id });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, 720);
  assert.equal(rows[0].status, "active");
});
test("ledger: the unique index on stageId blocks a duplicate entry", { skip }, async () => {
  const d = await newDesign();
  await save(d, "Cutting", { supplierId: sup, qty: 10, rate: 5 });
  await assert.rejects(Ledger.create({ supplierId: sup, stageId: stageOf(d, "Cutting").id, amount: 1 }), (e: any) => e.code === 11000);
});
test("ledger: cancelling work reverses the entry but keeps its history", { skip }, async () => {
  const d = await newDesign();
  const s = stageOf(d, "Printer");
  await save(d, "Printer", { supplierId: sup, qty: 50, rate: 10 });
  await designs.cancelWork(String(d.id), s.id, U);
  const rows = await Ledger.find({ stageId: s.id });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "cancelled");
  await save(d, "Printer", { supplierId: sup, qty: 50, rate: 12 }); // work restarted: the same entry becomes active again
  const again = await Ledger.find({ stageId: s.id });
  assert.equal(again.length, 1);
  assert.deepEqual([again[0].status, again[0].amount], ["active", 600]);
});
test("a supplier needs a quantity, and a rate can't be negative", { skip }, async () => {
  const d = await newDesign();
  await assert.rejects(save(d, "Cutting", { supplierId: sup }), /quantity/);
  await assert.rejects(save(d, "Cutting", { supplierId: sup, qty: 5, rate: -1 }), /negative/);
});
test("saving a rate never completes a stage", { skip }, async () => {
  const d = await newDesign();
  await save(d, "Grey Fabric", { supplierId: sup, qty: 10, rate: 5 });
  assert.notEqual(stageOf(await reload(d), "Grey Fabric").status, "Completed");
});
test("stages complete only in order, and only when confirmed", { skip }, async () => {
  const d = await newDesign();
  await assert.rejects(designs.confirmStage(String(d.id), stageOf(d, "Printer").id, U), /Complete Grey Fabric first/);
  await designs.confirmStage(String(d.id), stageOf(d, "Grey Fabric").id, U);
  await designs.confirmStage(String(d.id), stageOf(d, "Printer").id, U);
  await assert.rejects(designs.confirmStage(String(d.id), stageOf(d, "Printer").id, U), /already completed/);
});
test("optional stages don't block later ones", { skip }, async () => {
  const d = await newDesign();
  await completeAll(d); // Manual Work and Custom Work stay Pending
  const cur = await reload(d);
  assert.equal(stageOf(cur, "Stitching").status, "Completed");
  assert.equal(stageOf(cur, "Manual Work").status, "Pending");
});
test("a completed stage can't be cancelled and keeps its status when edited", { skip }, async () => {
  const d = await newDesign();
  await designs.confirmStage(String(d.id), stageOf(d, "Grey Fabric").id, U);
  await assert.rejects(designs.cancelWork(String(d.id), stageOf(d, "Grey Fabric").id, U), /can't be cancelled/);
  await save(d, "Grey Fabric", { status: "Pending", notes: "late edit" });
  assert.equal(stageOf(await reload(d), "Grey Fabric").status, "Completed");
});
test("custom stages sit just before Stock, names are unique", { skip }, async () => {
  const d = await newDesign();
  await designs.addCustomStage(String(d.id), "Dyeing", U);
  const cur = await reload(d);
  assert.equal(cur.stages.at(-1).name, "Stock");
  assert.equal(cur.stages.at(-2).name, "Dyeing");
  await assert.rejects(designs.addCustomStage(String(d.id), "dyeing", U), /already has a stage/);
});
test("final stock: refused until every required stage is complete", { skip }, async () => {
  const d = await newDesign();
  await assert.rejects(designs.finalize(String(d.id), 100, U), /Complete all required stages/);
  assert.equal(await StockItem.countDocuments({ designNo: d.no }), 0);
});
test("final stock: validates quantity, then works once only", { skip }, async () => {
  const d = await newDesign();
  await completeAll(d);
  await assert.rejects(designs.finalize(String(d.id), 0, U), /whole number/);
  await assert.rejects(designs.finalize(String(d.id), 2.5, U), /whole number/);
  await designs.finalize(String(d.id), 95, U);
  await assert.rejects(designs.finalize(String(d.id), 95, U), /already confirmed/);
  const items = await StockItem.find({ designNo: d.no });
  assert.equal(items.length, 1);
  assert.equal(await qtyOf(String(items[0]._id)), 95);
  assert.equal((await movementsOf(String(items[0]._id), "production")).length, 1);
  const done = await reload(d);
  assert.deepEqual([done.status, done.finalQty], ["achieved", 95]);
});
test("final stock: simultaneous clicks create one stock item", { skip }, async () => {
  const d = await newDesign();
  await completeAll(d);
  await Promise.allSettled([designs.finalize(String(d.id), 50, U), designs.finalize(String(d.id), 50, U), designs.finalize(String(d.id), 50, U)]);
  const items = await StockItem.find({ designNo: d.no });
  assert.equal(items.length, 1);
  assert.equal(await qtyOf(String(items[0]._id)), 50);
});
test("achieved designs are read-only", { skip }, async () => {
  const d = await newDesign();
  await completeAll(d);
  await designs.finalize(String(d.id), 10, U);
  await assert.rejects(designs.update(String(d.id), { name: "Changed", qty: 1 }, U), /can't be edited/);
  await assert.rejects(designs.addCustomStage(String(d.id), "Late stage", U), /can't be edited/);
  await assert.rejects(save(d, "Cutting", { supplierId: sup, qty: 1, rate: 1 }), /can't be edited/);
});
