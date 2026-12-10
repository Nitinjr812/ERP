// Branches: one business, several branches. Each branch must see only its own data, whatever page or report is opened.
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers";
import { browser, startApp } from "./client";
import { seed } from "../src/seed";
import { Customer } from "../src/models";
import { setTestBranch } from "../src/context";

const skip = !dbReady;
let server: Server, base = "", A = "", B = "";
const boss = browser(""), mgr = browser("");
const ids: Record<string, string> = {};
const today = () => new Date().toISOString();

before(async () => {
  if (skip) return;
  A = await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  ({ server, base } = startApp());
  Object.assign(boss, browser(base)); Object.assign(mgr, browser(base));
  assert.equal((await boss.login("boss@test.local", "Secret123")).status, 200);
});
after(async () => { server?.close(); await closeDb(); });

test("a Super Admin creates branches; names and codes can't repeat", { skip }, async () => {
  const r = await boss.post("/branches", { name: "Jaipur", code: "jpr", city: "Jaipur" });
  assert.equal(r.status, 200); B = r.data.id;
  assert.equal(r.data.code, "JPR");
  assert.equal((await boss.get("/branches")).data.length, 2);
  assert.equal((await boss.post("/branches", { name: "jaipur", code: "JP2" })).status, 409);
  assert.equal((await boss.post("/branches", { name: "Surat", code: "JPR" })).status, 409);
  assert.equal((await boss.post("/branches", { name: "Surat", code: "!" })).status, 400);
});

test("each branch sees only its own records, and has its own numbering", { skip }, async () => {
  // work in branch A (the default)
  const cA = (await boss.post("/customers", { name: "Alpha Textiles", phone: "9876543210" })).data;
  const sA = (await boss.post("/suppliers", { name: "Alpha Cutting", phone: "9812345678", category: "Cutting" })).data;
  const dA = (await boss.post("/designs", { name: "Floral", qty: 10 })).data;
  const iA = (await boss.post("/stock", { name: "Shirt", code: "SH-1", category: "Finished Goods", unit: "pcs", min: 1, purchaseRate: 50, sellingRate: 100, openingQty: 10 })).data;
  const invA = (await boss.post("/invoices", { customerId: cA.id, date: today(), items: [{ itemId: iA.id, qty: 2, rate: 100, discount: 0 }] })).data;
  Object.assign(ids, { cA: cA.id, sA: sA.id, dA: dA.id, iA: iA.id, invA: invA.id });
  assert.equal(dA.no, "D-1001");

  boss.useBranch(B); // switch to Jaipur
  for (const u of ["/customers", "/suppliers", "/designs", "/stock", "/invoices", "/stock-movements"]) assert.deepEqual((await boss.get(u)).data, [], `${u} must be empty in the other branch`);
  for (const u of [`/customers/${ids.cA}`, `/suppliers/${ids.sA}`, `/designs/${ids.dA}`, `/invoices/${ids.invA}`]) assert.equal((await boss.get(u)).status, 404, u);
  assert.equal((await boss.put(`/stock/${ids.iA}`, { name: "Hacked", code: "SH-1", category: "Finished Goods", unit: "pcs", min: 1, purchaseRate: 1, sellingRate: 1 })).status, 404);
  assert.equal((await boss.del(`/customers/${ids.cA}`)).status, 404);
  assert.equal((await boss.post(`/invoices/${ids.invA}/confirm`)).status, 404);

  // same names, codes and numbers are fine in a different branch
  const cB = (await boss.post("/customers", { name: "Alpha Textiles", phone: "9876543210" })).data;
  const dB = (await boss.post("/designs", { name: "Floral", qty: 10 })).data;
  const iB = (await boss.post("/stock", { name: "Shirt", code: "SH-1", category: "Finished Goods", unit: "pcs", min: 1, purchaseRate: 50, sellingRate: 100, openingQty: 5 })).data;
  const invB = (await boss.post("/invoices", { customerId: cB.id, date: today(), items: [{ itemId: iB.id, qty: 1, rate: 100, discount: 0 }] })).data;
  assert.equal(dB.no, "D-1001");
  assert.equal(invB.no, invA.no);
  Object.assign(ids, { cB: cB.id, iB: iB.id });
  assert.equal((await boss.post("/stock", { name: "Shirt 2", code: "sh-1", category: "Finished Goods", unit: "pcs", min: 1, purchaseRate: 1, sellingRate: 1 })).status, 409); // but not twice inside one branch

  // an invoice can't use another branch's customer or stock item
  const mixed = await boss.post("/invoices", { customerId: ids.cA, date: today(), items: [{ itemId: iB.id, qty: 1, rate: 1, discount: 0 }] });
  assert.equal(mixed.status, 400); assert.match(mixed.data.error, /customer/i);
  const mixed2 = await boss.post("/invoices", { customerId: cB.id, date: today(), items: [{ itemId: ids.iA, qty: 1, rate: 1, discount: 0 }] });
  assert.equal(mixed2.status, 400); assert.match(mixed2.data.error, /stock item/i);
  // stock in A was never touched by anything done in B
  boss.useBranch(A);
  assert.equal((await boss.get("/stock")).data.find((i: any) => i.id === ids.iA).qty, 10);
});

test("dashboard and reports are per branch", { skip }, async () => {
  for (const [branch, customers] of [[A, 1], [B, 1]] as const) {
    boss.useBranch(branch);
    const d = (await boss.get("/dashboard")).data;
    assert.equal(d.stats.customers, customers);
    assert.equal(d.stats.designs, 1);
    const r = (await boss.get("/reports/data")).data;
    assert.equal(r.customers.length, 1); assert.equal(r.stock.length, 1); assert.equal(r.invoices.length, 1);
  }
  // a brand new branch is completely empty
  const C = (await boss.post("/branches", { name: "Surat", code: "SRT" })).data.id;
  boss.useBranch(C);
  const d = (await boss.get("/dashboard")).data;
  assert.deepEqual([d.stats.customers, d.stats.suppliers, d.stats.designs, d.stats.stockUnits], [0, 0, 0, 0]);
  assert.equal((await boss.post("/designs", { name: "First in Surat", qty: 1 })).data.no, "D-1001");
  boss.useBranch(A);
});

test("a branch manager is locked to their branch: they can't read or switch to another", { skip }, async () => {
  const mk = await boss.post("/users", { name: "Manager Jaipur", username: "mgrb", role: "Manager", password: "Mgr12345", branchId: B });
  assert.equal(mk.status, 200);
  assert.equal((await mgr.login("mgrb", "Mgr12345")).status, 200);
  const me = (await mgr.get("/auth/me")).data;
  assert.deepEqual([me.branchName, me.role], ["Jaipur", "Manager"]);
  assert.equal((await mgr.get("/customers")).data.length, 1);
  assert.equal((await mgr.get("/customers")).data[0].id, ids.cB);
  mgr.useBranch(A); // tries to peek into branch A with the Super Admin's header
  assert.equal((await mgr.get("/customers")).data[0].id, ids.cB, "the header must be ignored for branch staff");
  assert.equal((await mgr.get(`/customers/${ids.cA}`)).status, 404);
  assert.equal((await mgr.get("/stock")).data.find((i: any) => i.id === ids.iA), undefined);
  assert.equal((await mgr.get("/branches")).data.length, 1);
  assert.equal((await mgr.post("/branches", { name: "Mine", code: "MIN" })).status, 403);
  assert.equal((await mgr.get("/users")).status, 403);
  assert.equal((await mgr.get("/activity")).status, 403);
});

test("users: branch staff must belong to a branch, Super Admins work across all", { skip }, async () => {
  assert.equal((await boss.post("/users", { name: "No Branch", username: "nob", role: "Staff", password: "Staff1234" })).status, 400);
  assert.equal((await boss.post("/users", { name: "Bad Branch", username: "nob2", role: "Staff", password: "Staff1234", branchId: "64b0000000000000000000aa" })).status, 400);
  assert.equal((await boss.post("/users", { name: "Second Admin", username: "admin2", role: "Super Admin", password: "Admin1234", branchId: B })).status, 200);
  const list = (await boss.get("/users")).data;
  assert.equal(list.find((u: any) => u.username === "admin2").branchId, undefined);
  assert.equal(list.find((u: any) => u.username === "mgrb").branchName, "Jaipur");
  assert.equal((await boss.post("/users", { name: "Dup", username: "MGRB", role: "Staff", password: "Staff1234", branchId: A })).status, 409);
  assert.equal((await boss.post("/users", { name: "Nobody", role: "Staff", password: "Staff1234", branchId: A })).status, 400); // needs an email or a username
});

test("photos and the activity log stay inside their branch", { skip }, async () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
  boss.useBranch(A);
  await boss.post(`/designs/${ids.dA}/photos`, { photo: PNG });
  const url = (await boss.get(`/designs/${ids.dA}`)).data.photos[0].replace("/api", "");
  assert.equal((await boss.get(url)).status, 200);
  boss.useBranch(B);
  assert.equal((await boss.get(url)).status, 200, "an <img> tag sends no branch header, so a Super Admin's photos must load whichever branch is open");
  assert.equal((await mgr.get(url)).status, 404, "but staff of another branch can't open it");
  const actB = (await boss.get("/activity")).data.map((a: any) => a.text).join("|");
  boss.useBranch(A);
  const actA = (await boss.get("/activity")).data.map((a: any) => a.text).join("|");
  assert.match(actA, /Created branch Jaipur/);
  assert.doesNotMatch(actB, /Created branch Jaipur/);
});

test("switching a branch off locks out its users, but not other branches", { skip }, async () => {
  assert.equal((await boss.put(`/branches/${B}`, { name: "Jaipur", code: "JPR", active: false })).status, 200);
  const r = await mgr.get("/customers");
  assert.equal(r.status, 403); assert.match(r.data.error, /switched off/);
  assert.equal((await browser(base).login("mgrb", "Mgr12345")).status, 403);
  boss.useBranch(B);
  assert.equal((await boss.get("/customers")).status, 403);
  boss.useBranch(A);
  assert.equal((await boss.get("/customers")).status, 200);
  // the last active branch can never be switched off
  const surat = (await boss.get("/branches")).data.find((b: any) => b.code === "SRT");
  assert.equal((await boss.put(`/branches/${surat.id}`, { name: "Surat", code: "SRT", active: false })).status, 200);
  const last = await boss.put(`/branches/${A}`, { name: "Test Branch", code: "TEST", active: false });
  assert.equal(last.status, 400); assert.match(last.data.error, /At least one branch/);
  assert.equal((await boss.put(`/branches/${surat.id}`, { name: "Surat", code: "SRT", active: true })).status, 200);
  assert.equal((await boss.put(`/branches/${B}`, { name: "Jaipur", code: "JPR", active: true })).status, 200);
  assert.equal((await mgr.get("/customers")).status, 200);
});

test("safety net: a database call with no branch is refused instead of reading every branch", { skip }, async () => {
  setTestBranch(undefined);
  try { await assert.rejects(Customer.find(), /No branch is selected/); await assert.rejects(Customer.countDocuments(), /No branch is selected/); }
  finally { setTestBranch(A); }
});
