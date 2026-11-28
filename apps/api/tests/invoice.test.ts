import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { actor, closeDb, dbReady, makeCustomer, makeInvoice, makeItem, movementsOf, qtyOf, resetDb } from "./helpers.js";
import { invoices } from "../src/services/inventory.js";

const skip = !dbReady;
let cust = "";
before(async () => { if (!skip) { await resetDb(); cust = await makeCustomer(); } });
after(async () => { await closeDb(); });
const A = actor("Accountant"), M = actor("Manager");

test("invoice numbers are sequential and unique", { skip }, async () => {
  const item = await makeItem(50);
  const nos: string[] = [];
  for (let i = 0; i < 3; i++) nos.push((await makeInvoice(cust, [{ itemId: item, qty: 1 }])).no);
  const year = new Date().getFullYear();
  assert.deepEqual(nos.map((x: string) => x.split("-").pop()), ["0001", "0002", "0003"]);
  assert.ok(nos.every((x: string) => x.startsWith(`INV-${year}-`)));
});
test("parallel invoice creation never repeats a number", { skip }, async () => {
  const item = await makeItem(50);
  const made = await Promise.all(Array.from({ length: 6 }, () => makeInvoice(cust, [{ itemId: item, qty: 1 }])));
  assert.equal(new Set(made.map((x: any) => x.no)).size, 6);
});
test("a draft does not touch stock", { skip }, async () => {
  const item = await makeItem(10);
  await makeInvoice(cust, [{ itemId: item, qty: 4 }]);
  assert.equal(await qtyOf(item), 10);
  assert.equal((await movementsOf(item, "sale")).length, 0);
});
test("confirm deducts once; confirming again changes nothing", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 4 }]);
  await invoices.confirm(inv.id, undefined, A);
  await invoices.confirm(inv.id, undefined, A);
  assert.equal(await qtyOf(item), 6);
  assert.equal((await movementsOf(item, "sale")).length, 1);
});
test("two simultaneous confirms of the same invoice deduct once", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 3 }]);
  await Promise.allSettled([invoices.confirm(inv.id, undefined, A), invoices.confirm(inv.id, undefined, A), invoices.confirm(inv.id, undefined, A)]);
  assert.equal(await qtyOf(item), 7);
  assert.equal((await movementsOf(item, "sale")).length, 1);
});
test("two invoices racing for the last stock: only one wins", { skip }, async () => {
  const item = await makeItem(5);
  const a = await makeInvoice(cust, [{ itemId: item, qty: 4 }]);
  const b = await makeInvoice(cust, [{ itemId: item, qty: 4 }]);
  const r = await Promise.allSettled([invoices.confirm(a.id, undefined, A), invoices.confirm(b.id, undefined, A)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(await qtyOf(item), 1);
});
test("short stock blocks confirm unless a permitted role gives a reason", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 20 }]);
  await assert.rejects(invoices.confirm(inv.id, undefined, A), /Insufficient stock/);
  await assert.rejects(invoices.confirm(inv.id, { reason: "ok" }, A), /Insufficient stock/); // reason too short
  await assert.rejects(invoices.confirm(inv.id, { reason: "owner approved" }, A), /permission/); // Accountant has no override
  assert.equal(await qtyOf(item), 10);
  await invoices.confirm(inv.id, { reason: "owner approved" }, M);
  assert.equal(await qtyOf(item), -10);
});
test("cancel restores stock once, and a cancelled invoice cannot be confirmed again", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 4 }]);
  await assert.rejects(invoices.cancel(inv.id, M), /Only confirmed/); // draft
  await invoices.confirm(inv.id, undefined, A);
  await invoices.cancel(inv.id, M);
  await invoices.cancel(inv.id, M);
  assert.equal(await qtyOf(item), 10);
  assert.equal((await movementsOf(item, "sale_cancel")).length, 1);
  await assert.rejects(invoices.confirm(inv.id, undefined, A), /cancelled/);
});
test("only drafts can be edited", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 1 }]);
  await invoices.confirm(inv.id, undefined, A);
  await assert.rejects(invoices.update(inv.id, { customerId: cust, date: new Date().toISOString(), items: [{ itemId: item, qty: 2, rate: 100, discount: 0 }] }, A), /Only draft/);
});
test("payments: confirmed only, never above the balance, status derived", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 10, rate: 100 }]); // total 1000
  const pay = (amount: number) => invoices.addPayment(inv.id, { amount, date: new Date().toISOString(), method: "Cash" }, A);
  await assert.rejects(pay(100), /confirmed invoices/);
  await invoices.confirm(inv.id, undefined, A);
  await pay(600);
  await assert.rejects(pay(500), /more than the outstanding/);
  assert.equal((await invoices.get(inv.id)).payStatus, "Partially Paid");
  await pay(400);
  const done = await invoices.get(inv.id);
  assert.equal(done.payStatus, "Paid");
  assert.equal(done.outstanding, 0);
});
test("cancel is blocked once a payment exists", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 2 }]);
  await invoices.confirm(inv.id, undefined, A);
  await invoices.addPayment(inv.id, { amount: 50, date: new Date().toISOString(), method: "UPI" }, A);
  await assert.rejects(invoices.cancel(inv.id, M), /payments or returns/);
  assert.equal(await qtyOf(item), 8);
});
test("returns: partial, capped at sold minus already returned, restock, credit the invoice", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 10, rate: 100 }]);
  await invoices.confirm(inv.id, undefined, A);
  await invoices.returnItems(inv.id, { lines: [{ itemId: item, qty: 4 }] }, A);
  assert.equal(await qtyOf(item), 4);
  const after1 = await invoices.get(inv.id);
  assert.equal(after1.returned, 400);
  assert.equal(after1.outstanding, 600);
  await assert.rejects(invoices.returnItems(inv.id, { lines: [{ itemId: item, qty: 7 }] }, A), /at most 6/);
  assert.equal(await qtyOf(item), 4);
  await invoices.returnItems(inv.id, { lines: [{ itemId: item, qty: 6 }] }, A);
  assert.equal(await qtyOf(item), 10);
  assert.equal((await invoices.get(inv.id)).outstanding, 0);
  await assert.rejects(invoices.cancel(inv.id, M), /payments or returns/);
});
test("returns need a confirmed invoice", { skip }, async () => {
  const item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 2 }]);
  await assert.rejects(invoices.returnItems(inv.id, { lines: [{ itemId: item, qty: 1 }] }, A), /confirmed invoices/);
});
