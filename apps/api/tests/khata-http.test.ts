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

test("purchases over HTTP: create with a new item and photo, pay, list, and stock follows", { skip }, async () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
  const r = await acct.post("/purchases", { supplierId: ids.sup, date: today(), items: [{ newItem: { name: "Grey Cloth", category: "Raw Material", unit: "meters" }, qty: 100, rate: 40, photo: PNG }], paid: { amount: 1000, method: "UPI" } });
  assert.equal(r.status, 200, JSON.stringify(r.data)); ids.pur = r.data.id;
  assert.deepEqual([r.data.total, r.data.paid, r.data.outstanding], [4000, 1000, 3000]);
  const item = (await boss.get("/stock")).data.find((i: any) => i.name === "Grey Cloth");
  assert.deepEqual([item.qty, item.unit], [100, "meters"]);
  assert.equal((await boss.get(item.photo.replace("/api", ""))).status, 200);
  assert.equal((await boss.get("/purchases")).data.length, 1);
  assert.equal((await boss.get(`/purchases/${ids.pur}`)).data.supplier.name, "Balaji");
  const sup = (await boss.get(`/suppliers/${ids.sup}`)).data;
  assert.equal(sup.totals.outstanding, 3000);
  assert.ok(sup.ledger.some((l: any) => l.kind === "purchase"));
  assert.equal((await acct.post(`/purchases/${ids.pur}/payments`, { amount: 5000, date: today(), method: "Cash" })).status, 400);
  assert.equal((await acct.post(`/purchases/${ids.pur}/payments`, { amount: 3000, date: today(), method: "Cash" })).status, 200);
  assert.equal((await boss.get(`/purchases/${ids.pur}`)).data.outstanding, 0);
});

test("who may do what", { skip }, async () => {
  const body = { supplierId: ids.sup, date: today(), items: [{ newItem: { name: "X", category: "Raw Material", unit: "pcs" }, qty: 1, rate: 1 }] };
  assert.equal((await staff.post("/purchases", body)).status, 403);
  assert.equal((await staff.get("/cashbook")).status, 403);
  assert.equal((await staff.post("/cashbook", { type: "in", amount: 5, date: today(), mode: "Cash" })).status, 403);
  assert.equal((await acct.get("/cashbook")).status, 200);
  assert.equal((await acct.post("/cashbook", { type: "in", amount: 500, date: today(), mode: "Cash", party: "Owner", note: "Opening" })).status, 200);
  const d = (await boss.post("/designs", { name: "To delete", qty: 10 })).data;
  assert.equal((await acct.del(`/designs/${d.id}`)).status, 403, "deleting a design is for managers");
  assert.equal((await staff.del(`/designs/${d.id}/stages/${d.stages?.[0]?.id ?? "x"}`)).status, 403);
  assert.equal((await mgr.del(`/designs/${d.id}`)).status, 200);
  assert.equal((await mgr.get(`/designs/${d.id}`)).status, 404);
});

test("the cash book over HTTP: payments appear by themselves, bad dates are a clean error, entries from payments are locked", { skip }, async () => {
  const r = (await acct.get(`/cashbook?from=${day()}&to=${day()}`)).data;
  assert.equal(r.totalOut, 4000, "1000 by UPI and 3000 by cash paid to the supplier");
  assert.equal(r.totalIn, 500);
  assert.equal(r.closing, -3500);
  assert.equal((await acct.get("/cashbook?from=2026-13-01&to=2026-13-02")).status, 400);
  const locked = r.entries.find((e: any) => e.locked);
  assert.equal((await acct.del(`/cashbook/${locked.id}`)).status, 400);
  const manual = r.entries.find((e: any) => !e.locked);
  assert.equal((await acct.put(`/cashbook/${manual.id}`, { type: "in", amount: 600, date: today(), mode: "Cash", note: "Opening" })).status, 200);
  assert.equal((await acct.get(`/cashbook?from=${day()}&to=${day()}`)).data.totalIn, 600);
  assert.equal((await acct.del(`/cashbook/${manual.id}`)).status, 200);
});

test("another branch sees none of this", { skip }, async () => {
  boss.useBranch(B);
  assert.deepEqual((await boss.get("/purchases")).data, []);
  assert.equal((await boss.get(`/purchases/${ids.pur}`)).status, 404);
  assert.equal((await boss.post(`/purchases/${ids.pur}/cancel`)).status, 404);
  const cb = (await boss.get(`/cashbook?from=${day()}&to=${day()}`)).data;
  assert.deepEqual([cb.entries.length, cb.opening, cb.closing], [0, 0, 0]);
  assert.equal((await boss.get("/stock")).data.some((i: any) => i.name === "Grey Cloth"), false);
  boss.useBranch(A);
});
