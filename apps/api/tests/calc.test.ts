import { test } from "node:test";
import assert from "node:assert/strict";
import { calcLine, calcTotals, netOf, r2 } from "../src/calc.js";

test("line total: discount first, then tax added on top (exclusive)", () => {
  const l = calcLine({ qty: 2, rate: 100, discount: 10, taxRate: 18, taxInclusive: false });
  assert.deepEqual(l, { gross: 200, discountAmt: 20, taxable: 180, tax: 32.4, total: 212.4 });
});
test("line total: inclusive tax is carved out of the price, total unchanged", () => {
  const l = calcLine({ qty: 2, rate: 100, discount: 10, taxRate: 18, taxInclusive: true });
  assert.equal(l.total, 180);
  assert.equal(r2(l.taxable + l.tax), 180);
  assert.equal(l.taxable, 152.54);
});
test("no tax, no discount: total is qty x rate", () => {
  assert.equal(calcLine({ qty: 3, rate: 33.33, discount: 0, taxRate: 0, taxInclusive: false }).total, 99.99);
});
test("invoice totals add up from the lines", () => {
  const a = calcLine({ qty: 1, rate: 100, discount: 0, taxRate: 5, taxInclusive: false });
  const b = calcLine({ qty: 2, rate: 50, discount: 0, taxRate: 12, taxInclusive: false });
  const t = calcTotals([a, b]);
  assert.deepEqual(t, { subtotal: 200, discountTotal: 0, taxTotal: 17, total: 217 });
});

const inv = (o: any) => ({ status: "confirmed", total: 1000, payments: [], returns: [], ...o });
test("payment status is derived from payments, never typed", () => {
  assert.equal(netOf(inv({})).payStatus, "Unpaid");
  assert.equal(netOf(inv({ payments: [{ amount: 400 }] })).payStatus, "Partially Paid");
  assert.equal(netOf(inv({ payments: [{ amount: 400 }, { amount: 600 }] })).payStatus, "Paid");
});
test("returns reduce what is owed", () => {
  const n = netOf(inv({ payments: [{ amount: 400 }], returns: [{ value: 100 }] }));
  assert.deepEqual([n.net, n.outstanding], [900, 500]);
  assert.equal(netOf(inv({ payments: [{ amount: 900 }], returns: [{ value: 100 }] })).payStatus, "Paid");
});
test("drafts and cancelled invoices never show an outstanding balance", () => {
  assert.equal(netOf(inv({ status: "draft" })).outstanding, 0);
  assert.equal(netOf(inv({ status: "cancelled" })).outstanding, 0);
});
