// Data saved before branches existed must end up in the first branch, with numbering preserved. `npm run seed` does the upgrade.
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { closeDb, dbReady, resetDb } from "./helpers";
import { seed } from "../src/seed";
import { runInBranch } from "../src/context";
import { Counter, Customer, Design, User } from "../src/models";
import { designs } from "../src/services/designs";

const skip = !dbReady;
let first = "";
const raw = (name: string) => mongoose.connection.db!.collection(name);
before(async () => { if (!skip) first = await resetDb(); });
after(async () => { await closeDb(); });

test("older records, users and counters are moved into the first branch; old indexes are replaced", { skip }, async () => {
  // what a pre-branch database looked like
  await raw("customers").insertOne({ name: "Old Customer", phone: "9999999999", createdAt: new Date() });
  await raw("designs").insertOne({ no: "D-1003", name: "Old Design", status: "in_process", stages: [], photos: [], createdAt: new Date() });
  await raw("users").insertOne({ name: "Old Manager", email: "old@test.local", role: "Manager", active: true, passwordHash: "x", createdAt: new Date() });
  await raw("counters").insertMany([{ _id: "design" as any, seq: 1003 }, { _id: "invoice:INV-2026-" as any, seq: 7 }]);
  await raw("designs").createIndex({ no: 1 }, { unique: true, name: "no_1" });

  await seed("boss@test.local", "Secret123", "Boss");

  assert.equal((await raw("customers").findOne({ name: "Old Customer" }))!.branchId, first);
  assert.equal((await raw("designs").findOne({ name: "Old Design" }))!.branchId, first);
  assert.equal((await raw("users").findOne({ email: "old@test.local" }))!.branchId, first);
  assert.equal((await User.findOne({ email: "boss@test.local" }))!.branchId, undefined, "Super Admin stays outside any single branch");
  assert.equal((await Counter.findById(`${first}:design`))!.seq, 3);
  assert.equal(await Counter.findById("design"), null);
  assert.equal((await Counter.findById(`${first}:invoice:INV-2026-`))!.seq, 7);
  assert.equal(await Counter.findById("invoice:INV-2026-"), null);
  assert.ok(!(await raw("designs").indexes()).some((i) => i.name === "no_1"), "the old global unique index on the design number is gone");

  // the next design continues the old numbering, and old data is visible to the first branch only
  const next = await runInBranch(first, () => designs.create({ name: "New", qty: 1 }, { id: "u", name: "t", role: "Manager" } as any));
  assert.equal(next.no, "D-1004");
  assert.equal(await runInBranch(first, () => Customer.countDocuments({ name: "Old Customer" })), 1);
  assert.equal(await runInBranch(first, () => Design.countDocuments()), 2);
});

test("running the upgrade again changes nothing", { skip }, async () => {
  const snap = async () => JSON.stringify([await raw("customers").find().toArray(), await raw("counters").find().sort({ _id: 1 }).toArray(), await raw("branches").find().toArray(), await raw("users").countDocuments()]);
  const before = await snap();
  await seed("boss@test.local", "Secret123", "Boss");
  assert.equal(await snap(), before);
});
