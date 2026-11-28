import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { closeDb, dbReady, makeItem, movementsOf, qtyOf, resetDb, actor } from "./helpers.js";
import { StockMovement } from "../src/models.js";
import { tx } from "../src/db.js";
import { applyMovement } from "../src/services/stockcore.js";
import { stock } from "../src/services/inventory.js";

const skip = !dbReady;
before(async () => { if (!skip) await resetDb(); });
after(async () => { await closeDb(); });

test("the same source can only change stock once (idempotent)", { skip }, async () => {
  const id = await makeItem(10);
  const run = () => tx((s) => applyMovement(s, id, "in", 5, "test", "src-1", { by: "t" }));
  assert.equal(await run(), true);
  assert.equal(await run(), false);
  assert.equal(await qtyOf(id), 15);
  assert.equal((await movementsOf(id, "in")).filter((m) => m.sourceId === "src-1").length, 1);
});
test("unique index blocks a duplicate movement even if the code check is bypassed", { skip }, async () => {
  const id = await makeItem(1);
  await StockMovement.create({ itemId: id, type: "in", qty: 1, sourceType: "x", sourceId: "y" });
  await assert.rejects(StockMovement.create({ itemId: id, type: "in", qty: 1, sourceType: "x", sourceId: "y" }), (e: any) => e.code === 11000);
});
test("a deduction larger than stock is refused and changes nothing", { skip }, async () => {
  const id = await makeItem(3);
  await assert.rejects(stock.move(id, { kind: "out", qty: 5 }, actor("Manager")), /Not enough stock/);
  assert.equal(await qtyOf(id), 3);
  assert.equal((await movementsOf(id, "out")).length, 0);
});
test("negative stock needs a reason AND a permitted role", { skip }, async () => {
  const id = await makeItem(2);
  await assert.rejects(stock.move(id, { kind: "out", qty: 5, override: { reason: "" } }, actor("Manager")), /Not enough stock/);
  await assert.rejects(stock.move(id, { kind: "out", qty: 5, override: { reason: "customer waiting" } }, actor("Stock Manager")), /permission/);
  assert.equal(await qtyOf(id), 2);
  await stock.move(id, { kind: "out", qty: 5, override: { reason: "customer waiting" } }, actor("Manager"));
  assert.equal(await qtyOf(id), -3);
  assert.match(String((await movementsOf(id, "out"))[0].note), /customer waiting/);
});
test("parallel deductions can never push stock below zero", { skip }, async () => {
  const id = await makeItem(5);
  const r = await Promise.allSettled(Array.from({ length: 8 }, () => stock.move(id, { kind: "out", qty: 1 }, actor("Manager"))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 5);
  assert.equal(await qtyOf(id), 0);
  assert.equal((await movementsOf(id, "out")).length, 5);
});

// The guard inside applyMovement is the last line of defence (every sale, return and production entry goes through it),
// so it is tested directly, without the checks the callers do first.
test("applyMovement itself refuses to go below zero", { skip }, async () => {
  const id = await makeItem(3);
  await assert.rejects(tx((s) => applyMovement(s, id, "out", -5, "test", "neg-1", { by: "t" })), /Not enough stock/);
  assert.equal(await qtyOf(id), 3);
  assert.equal((await movementsOf(id, "out")).length, 0);
});
test("applyMovement: parallel deductions with different sources can't oversell", { skip }, async () => {
  const id = await makeItem(4);
  const r = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => tx((s) => applyMovement(s, id, "out", -1, "test", `race-${i}`, { by: "t" }))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 4);
  assert.equal(await qtyOf(id), 0);
  assert.equal((await movementsOf(id, "out")).length, 4);
});
