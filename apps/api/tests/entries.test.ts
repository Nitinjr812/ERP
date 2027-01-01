// The new money screens over real HTTP: who may use them, and that every branch keeps its own purchases and cash book.
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers";
import { browser, startApp } from "./client";
import { seed } from "../src/seed";

const skip = !dbReady;
let server: Server, base = "", A = "", B = "";
let boss: ReturnType<typeof browser>, acct: ReturnType<typeof browser>, staff: ReturnType<typeof browser>, mgr: ReturnType<typeof browser>;
const ids: Record<string, string> = {};
const today = () => new Date().toISOString();
const day = () => new Date().toISOString().slice(0, 10);

before(async () => {
  if (skip) return;
  A = await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  ({ server, base } = startApp());
  [boss, acct, staff, mgr] = [browser(base), browser(base), browser(base), browser(base)];
  await boss.login("boss@test.local", "Secret123");
  B = (await boss.post("/branches", { name: "Jaipur", code: "JPR" })).data.id;
  for (const [who, role, b] of [["acct1", "Accountant", acct], ["staff1", "Staff", staff], ["mgr1", "Manager", mgr]] as const) {
    await boss.post("/users", { name: who, username: who, role, password: "Passw0rd123", branchId: A });
    await b.login(who, "Passw0rd123");
  }
  ids.sup = (await boss.post("/suppliers", { name: "Balaji", phone: "9812345678", category: "Cutting" })).data.id;
});
after(async () => { server?.close(); await closeDb(); });

test("gave / got, edit, delete, uploads and date-wise delete", { skip }, async () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
  const url = (await boss.post("/uploads", { photo: PNG })).data.url;
  assert.match(url, /^\/api\/files\//);
  const sup = async () => (await boss.get(`/suppliers/${ids.sup}`)).data;
  const book = async () => (await boss.get(`/cashbook?from=2020-01-01&to=${day()}`)).data.entries;
  assert.equal((await staff.post(`/suppliers/${ids.sup}/got`, { amount: 5, date: "2025-01-05" })).status, 403);
  assert.equal((await acct.post(`/suppliers/${ids.sup}/got`, { amount: 500, date: "2025-01-05", cash: true })).status, 200);
  assert.equal((await acct.post(`/suppliers/${ids.sup}/payments`, { amount: 200, date: "2025-01-06", method: "UPI" })).status, 200);
  assert.equal((await sup()).totals.outstanding, 300);
  const got = (await sup()).ledger[0].id, pay = (await sup()).payments[0].id;
  assert.equal((await acct.put(`/supplier-entries/${got}`, { amount: 900, date: "2025-01-02" })).status, 200);
  assert.equal((await acct.put(`/supplier-payments/${pay}`, { amount: 400, date: "2025-01-03" })).status, 200);
  assert.equal((await sup()).totals.outstanding, 500);
  assert.deepEqual((await book()).map((e: any) => [e.type, e.amount]), [["in", 900], ["out", 400]]);
  assert.equal((await acct.del(`/supplier-payments/${pay}`)).status, 200);
  assert.equal((await sup()).totals.outstanding, 900);
  assert.equal((await book()).length, 1);
  // editing and deleting a payment made on a purchase keeps the bill in step
  const p = (await acct.post("/purchases", { supplierId: ids.sup, date: today(), items: [{ newItem: { name: "Lace", category: "Raw Material", unit: "meters" }, qty: 10, rate: 100 }], paid: { amount: 300, method: "Cash" } })).data;
  const pid = (await sup()).payments[0].id;
  assert.equal((await acct.put(`/supplier-payments/${pid}`, { amount: 600, date: day() })).status, 200);
  assert.equal((await boss.get(`/purchases/${p.id}`)).data.paid, 600);
  assert.equal((await acct.put(`/supplier-payments/${pid}`, { amount: 5000, date: day() })).status, 400);
  const clean = { what: "supplier", from: "2020-01-01", to: day(), dryRun: true };
  assert.equal((await acct.post("/cleanup", clean)).status, 403);
  boss.useBranch(B);
  assert.equal((await boss.post("/cleanup", { ...clean, dryRun: false })).data.count, 0, "another branch is untouched");
  boss.useBranch(A);
  assert.equal((await boss.post("/cleanup", clean)).data.count, 2);
  assert.equal((await boss.post("/cleanup", { ...clean, dryRun: false })).data.count, 2);
  assert.equal((await boss.get(`/purchases/${p.id}`)).data.paid, 0);
  assert.equal((await sup()).totals.outstanding, 1000, "only the purchase itself is still owed");
  assert.equal((await book()).length, 0);
});

test("date-wise delete of the design book leaves supplier amounts alone", { skip }, async () => {
  const d = (await boss.post("/designs", { name: "Old Kurti", qty: 5 })).data;
  const stage = d.stages[0];
  assert.equal((await boss.put(`/designs/${d.id}/stages/${stage.id}`, { status: "In Progress", required: true, supplierId: ids.sup, qty: 5, rate: 10 })).status, 200);
  const due = async () => (await boss.get(`/suppliers/${ids.sup}`)).data.totals.outstanding;
  const before = await due();
  const clean = { what: "design", from: "2020-01-01", to: "2099-01-01", dryRun: true };
  assert.equal((await acct.post("/cleanup", clean)).status, 403);
  assert.equal((await boss.post("/cleanup", { ...clean, to: "2020-01-02" })).data.count, 0, "dates outside the range are kept");
  assert.equal((await boss.post("/cleanup", clean)).data.count, 1);
  assert.equal((await boss.get("/designs")).data.length, 1, "a dry run deletes nothing");
  assert.equal((await boss.post("/cleanup", { ...clean, dryRun: false })).data.count, 1);
  assert.equal((await boss.get("/designs")).data.length, 0);
  assert.equal(await due(), before);
});
