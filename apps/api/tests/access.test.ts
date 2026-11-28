import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { closeDb, dbReady, resetDb } from "./helpers.js";
import { can } from "../src/access.js";

const skip = !dbReady;
before(async () => { if (!skip) await resetDb(); });
after(async () => { await closeDb(); });

test("Super Admin can do everything", { skip }, async () => {
  for (const p of ["users.manage", "billing.cancel", "settings.manage", "anything.else"]) assert.equal(await can("Super Admin", p), true);
});
test("user management is Super Admin only", { skip }, async () => {
  for (const r of ["Manager", "Accountant", "Stock Manager", "Staff"]) assert.equal(await can(r, "users.manage"), false);
});
test("money and stock rules follow the role matrix", { skip }, async () => {
  assert.equal(await can("Staff", "billing.confirm"), false);
  assert.equal(await can("Accountant", "billing.confirm"), true);
  assert.equal(await can("Accountant", "billing.override"), false);
  assert.equal(await can("Manager", "billing.override"), true);
  assert.equal(await can("Stock Manager", "stock.override"), false);
  assert.equal(await can("Stock Manager", "designs.finalize"), true);
  assert.equal(await can("Accountant", "customers.delete"), false);
});
test("unknown roles and unknown permissions are denied", { skip }, async () => {
  assert.equal(await can("Intern", "billing.create"), false);
  assert.equal(await can("Manager", "does.not.exist"), false);
});
