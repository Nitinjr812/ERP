// Purchases that add stock, the cash book, stock statements, and the design book changes
// (stages that use stock, deleting stages and designs, stage photos, finished designs carrying photo and cost into stock).
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { actor, closeDb, dbReady, makeCustomer, makeInvoice, makeItem, movementsOf, qtyOf, resetDb } from "./helpers";
import { CashEntry, Design, FileDoc, Ledger, StockItem, Supplier } from "../src/models";
import { designs } from "../src/services/designs";
import { invoices, stock } from "../src/services/inventory";
import { purchases } from "../src/services/purchases";
import { cashbook, postCash } from "../src/services/cashbook";
import { suppliers } from "../src/services/parties";

const skip = !dbReady;
const U = actor("Manager"), A = actor("Accountant");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const today = () => new Date().toISOString();
let sup = "";
before(async () => { if (skip) return; await resetDb(); sup = String((await Supplier.create({ name: "Balaji Textiles", phone: "9812345678", category: "Cutting", createdAt: new Date() }))._id); });
after(async () => { await closeDb(); });
const owed = async () => (await suppliers.get(sup)).totals.outstanding as number;

// ---------------------------------------------------------------- purchases
test("a purchase adds stock (new and existing items, with photos) and becomes money owed to the supplier", { skip }, async () => {
  const old = await makeItem(5, { purchaseRate: 40 });
  const p = await purchases.create({ supplierId: sup, date: today(), notes: "First lot", items: [
    { itemId: old, qty: 10, rate: 50 },
    { newItem: { name: "Rayon Fabric", category: "Raw Material", unit: "pcs", sellingRate: 90 }, qty: 20, rate: 30, photo: PNG },
  ] }, A);
  assert.match(p.no, /^PUR-\d{4}-0001$/);
  assert.equal(p.total, 1100);
  assert.equal(await qtyOf(old), 15);
  const fresh = (await StockItem.findOne({ name: "Rayon Fabric" }))!;
  assert.deepEqual([fresh.qty, fresh.purchaseRate, fresh.sellingRate], [20, 30, 90]);
  assert.match(fresh.photo, /^\/api\/files\/.+\.png$/);
  assert.ok(await FileDoc.findById(fresh.photo.split("/").pop()), "the photo is stored");
  assert.equal((await StockItem.findById(old))!.purchaseRate, 50, "the latest buying price is remembered");
  assert.equal((await movementsOf(old, "purchase")).length, 1);
  assert.equal(await owed(), 1100);
  const led = await Ledger.findOne({ purchaseId: p.id });
  assert.deepEqual([led!.kind, led!.amount, led!.status], ["purchase", 1100, "active"]);
});

test("paying at purchase time and later: balances follow, and every payment lands in the cash book", { skip }, async () => {
  const item = await makeItem(0);
  const p = await purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 10, rate: 100 }], paid: { amount: 400, method: "UPI" } }, A);
  assert.equal(p.paid, 400); assert.equal(p.outstanding, 600);
  await assert.rejects(purchases.addPayment(p.id, { amount: 700, date: today(), method: "Cash" }, A), /more than what is still due/);
  await purchases.addPayment(p.id, { amount: 600, date: today(), method: "Cash" }, A);
  const got = await purchases.get(p.id);
  assert.deepEqual([got.paid, got.outstanding], [1000, 0]);
  const cash = await CashEntry.find({ note: `Purchase ${p.no}` });
  assert.deepEqual(cash.map((c: any) => [c.type, c.amount, c.mode, c.party]).sort(), [["out", 400, "UPI", "Balaji Textiles"], ["out", 600, "Cash", "Balaji Textiles"]].sort());
  assert.equal(await owed(), 1100, "the first purchase is still unpaid; this one is settled");
});

test("two lines for the same item add up in stock exactly once", { skip }, async () => {
  const item = await makeItem(0);
  await purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 5, rate: 10 }, { itemId: item, qty: 7, rate: 12 }] }, A);
  assert.equal(await qtyOf(item), 12);
  assert.equal((await movementsOf(item, "purchase")).length, 1);
});

test("cancelling a purchase takes the goods out again and reverses the amount owed; paid purchases can't be cancelled", { skip }, async () => {
  const item = await makeItem(0);
  const before = await owed();
  const p = await purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 10, rate: 10 }] }, A);
  assert.equal(await owed(), before + 100);
  await purchases.cancel(p.id, A); await purchases.cancel(p.id, A);
  assert.equal(await qtyOf(item), 0);
  assert.equal(await owed(), before);
  assert.equal((await movementsOf(item, "purchase_cancel")).length, 1);
  const q = await purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 10, rate: 10 }], paid: { amount: 10, method: "Cash" } }, A);
  await assert.rejects(purchases.cancel(q.id, A), /Payments were made/);
  const r = await purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 10, rate: 10 }] }, A);
  await invoices.confirm((await makeInvoice(await makeCustomer(), [{ itemId: item, qty: 15 }])).id, undefined, A); // 15 of the 20 are sold
  await assert.rejects(purchases.cancel(r.id, A), /Not enough stock/);
});

test("purchase input is checked", { skip }, async () => {
  const item = await makeItem(1);
  await assert.rejects(purchases.create({ supplierId: "64b0000000000000000000aa", date: today(), items: [{ itemId: item, qty: 1, rate: 1 }] }, A), /Choose a supplier/);
  await assert.rejects(purchases.create({ supplierId: sup, date: today(), items: [] }, A), /at least one item/);
  await assert.rejects(purchases.create({ supplierId: sup, date: today(), items: [{ qty: 1, rate: 1 }] }, A), /stock item or add a new one/);
  await assert.rejects(purchases.create({ supplierId: sup, date: today(), items: [{ newItem: { name: "Odd", category: "Raw Material", unit: "parsecs" }, qty: 1, rate: 1 }] }, A), /unit/);
  const taken = (await StockItem.findById(item))!.code;
  await assert.rejects(purchases.create({ supplierId: sup, date: today(), items: [{ newItem: { name: "Dup", code: taken, category: "Raw Material", unit: "pcs" }, qty: 1, rate: 1 }] }, A), /already used/);
  await assert.rejects(purchases.create({ supplierId: sup, date: today(), items: [{ itemId: item, qty: 1, rate: 10 }], paid: { amount: 50, method: "Cash" } }, A), /more than the purchase total/);
  assert.equal(await qtyOf(item), 1, "a refused purchase changes nothing");
});

// ---------------------------------------------------------------- stock statement
test("stock statement: made / sold with bill numbers / balance / value", { skip }, async () => {
  const item = await makeItem(500, { purchaseRate: 60, sellingRate: 100 });
  const cust = await makeCustomer();
  const b1 = await makeInvoice(cust, [{ itemId: item, qty: 80 }]); await invoices.confirm(b1.id, undefined, A);
  const b2 = await makeInvoice(cust, [{ itemId: item, qty: 30 }]); await invoices.confirm(b2.id, undefined, A);
  const s = await stock.statement(item);
  assert.deepEqual(s.lines.map((l: any) => [l.qtyIn, l.qtyOut, l.balance]), [[500, 0, 500], [0, 80, 420], [0, 30, 390]]);
  assert.equal(s.lines[0].particulars, "Opening stock");
  assert.equal(s.lines[1].particulars, `Sold – bill ${b1.no}`);
  assert.equal(s.lines[2].ref, b2.no);
  assert.deepEqual([s.totalIn, s.totalOut, s.closingQty, s.currentQty, s.valueCost, s.valueSelling], [500, 110, 390, 390, 23400, 39000]);
  const later = await stock.statement(item, { from: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) });
  assert.deepEqual([later.openingQty, later.lines.length, later.closingQty], [390, 0, 390]);
  await assert.rejects(stock.statement("64b0000000000000000000aa"), /not found/);
});

// ---------------------------------------------------------------- cash book
test("cash book: bill payments and supplier payments post themselves, manual entries are editable, balances run", { skip }, async () => {
  await CashEntry.deleteMany({});
  const cust = await makeCustomer("Cash Customer"), item = await makeItem(10);
  const inv = await makeInvoice(cust, [{ itemId: item, qty: 5, rate: 100 }]);
  await invoices.confirm(inv.id, undefined, A);
  await invoices.addPayment(inv.id, { amount: 300, date: today(), method: "Cash" }, A);
  await suppliers.addPayment(sup, { amount: 200, date: today(), method: "UPI", note: "Advance" }, A);
  await cashbook.add({ type: "in", amount: 1000, date: today(), mode: "Cash", party: "Owner", note: "Capital" }, A);
  await cashbook.add({ type: "out", amount: 100, date: today(), mode: "Cash", note: "Tea and snacks" }, A);
  const day = new Date().toISOString().slice(0, 10);
  const r = await cashbook.range(day, day);
  assert.deepEqual([r.opening, r.totalIn, r.totalOut, r.closing], [0, 1300, 300, 1000]);
  assert.deepEqual(r.entries.map((e: any) => e.balance), [300, 100, 1100, 1000], "a running balance after every entry");
  const auto = r.entries.filter((e: any) => e.locked);
  assert.equal(auto.length, 2);
  assert.deepEqual(auto.map((e: any) => [e.type, e.party]).sort(), [["in", "Cash Customer"], ["out", "Balaji Textiles"]].sort());
  const manual = r.entries.find((e: any) => e.note === "Tea and snacks");
  await cashbook.update(manual.id, { type: "out", amount: 150, date: today(), mode: "Cash", note: "Tea and snacks" }, A);
  await assert.rejects(cashbook.update(auto[0].id, { type: "in", amount: 1, date: today(), mode: "Cash" }, A), /comes from a payment/);
  await assert.rejects(cashbook.remove(auto[0].id, A), /comes from a payment/);
  await cashbook.remove(manual.id, A);
  assert.equal((await cashbook.range(day, day)).closing, 1100, "300 in, 200 out, 1000 in, and the 100 out was deleted");
  const tomorrow = new Date(Date.now() + 36 * 3600e3).toISOString().slice(0, 10);
  const next = await cashbook.range(tomorrow, tomorrow);
  assert.deepEqual([next.opening, next.totalIn, next.totalOut, next.entries.length], [1100, 0, 0, 0], "yesterday's closing is today's opening");
  await assert.rejects(cashbook.range("2026-13-01", day), /valid dates/);
  await assert.rejects(cashbook.range(day, "2020-01-01"), /after the end date/);
  await assert.rejects(cashbook.add({ type: "in", amount: 0, date: today(), mode: "Cash" }, A), /greater than zero/);
});

test("the same payment can never be posted to the cash book twice", { skip }, async () => {
  const before = await CashEntry.countDocuments();
  for (let i = 0; i < 3; i++) await postCash(null, { date: new Date(), type: "in", amount: 10, source: "invoice-payment", sourceId: "same-payment", by: "t" });
  assert.equal(await CashEntry.countDocuments(), before + 1);
});

// ---------------------------------------------------------------- design book
const newDesign = async (extra: Record<string, unknown> = {}) => designs.create({ name: "Floral", qty: 100, ...extra }, U);
const stageOf = (d: any, name: string) => d.stages.find((s: any) => s.name === name);
const save = (d: any, name: string, v: any = {}) => designs.saveStage(String(d.id), stageOf(d, name).id, { required: true, status: "In Progress", ...v }, U);
const fresh = (d: any) => designs.get(String(d.id));

test("a stage that uses stock takes it out, and changes give or take the difference exactly once", { skip }, async () => {
  const grey = await makeItem(100);
  const d = await newDesign();
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 30 }] });
  assert.equal(await qtyOf(grey), 70);
  assert.equal((await movementsOf(grey, "consume"))[0].note, `${d.no} – Grey Fabric`);
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 30 }] });
  assert.equal(await qtyOf(grey), 70, "saving the same thing again changes nothing");
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 45 }] });
  assert.equal(await qtyOf(grey), 55);
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 20 }] });
  assert.equal(await qtyOf(grey), 80);
  assert.deepEqual(stageOf(await fresh(d), "Grey Fabric").materials.map((m: any) => [m.name.startsWith("Item"), m.qty]), [[true, 20]]);
  await assert.rejects(save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 500 }] }), /Not enough stock/);
  assert.equal(await qtyOf(grey), 80, "a refused change takes nothing");
  await save(d, "Grey Fabric", { materials: [] });
  assert.equal(await qtyOf(grey), 100, "removing it gives everything back");
});

test("deleting a stage reverses its supplier cost and returns its stock; the Stock stage can't be deleted", { skip }, async () => {
  const grey = await makeItem(100);
  const d = await newDesign();
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 40 }] });
  await save(d, "Cutting", { supplierId: sup, qty: 100, rate: 5 });
  const cutting = stageOf(d, "Cutting").id;
  const before = await owed();
  await designs.removeStage(String(d.id), cutting, U);
  assert.equal((await Ledger.findOne({ stageId: cutting }))!.status, "cancelled");
  assert.equal(await owed(), before - 500);
  let cur = await fresh(d);
  assert.equal(cur.stages.length, 9);
  assert.deepEqual(cur.stages.map((s: any) => s.order), [...Array(9).keys()]);
  await designs.removeStage(String(d.id), stageOf(cur, "Grey Fabric").id, U);
  assert.equal(await qtyOf(grey), 100);
  cur = await fresh(d);
  await assert.rejects(designs.removeStage(String(d.id), stageOf(cur, "Stock").id, U), /Stock stage can't be deleted/);
  await assert.rejects(designs.removeStage(String(d.id), "nope", U), /Stage not found/);
});

test("deleting a design reverses every cost and returns all stock; designs already in stock can't be deleted", { skip }, async () => {
  const grey = await makeItem(50);
  const d = await newDesign();
  await save(d, "Grey Fabric", { materials: [{ itemId: grey, qty: 25 }] });
  await save(d, "Printer", { supplierId: sup, qty: 10, rate: 20 });
  const before = await owed();
  await designs.remove(String(d.id), U);
  assert.equal(await Design.findById(d.id), null);
  assert.equal(await qtyOf(grey), 50);
  assert.equal(await owed(), before - 200);
  assert.equal((await Ledger.find({ designNo: d.no })).every((l: any) => l.status === "cancelled"), true, "the history stays");
  await assert.rejects(designs.remove(String(d.id), U), /not found/i);

  const done = await newDesign();
  for (const s of (await fresh(done)).stages.filter((x: any) => x.required && !x.final)) await designs.confirmStage(String(done.id), s.id, U);
  await designs.finalize(String(done.id), 100, U);
  await assert.rejects(designs.remove(String(done.id), U), /already in stock/);
});

test("a stage keeps up to 3 photos", { skip }, async () => {
  const d = await newDesign();
  await save(d, "Cutting", { photos: [PNG, PNG] });
  const s = stageOf(await fresh(d), "Cutting");
  assert.equal(s.photos.length, 2);
  assert.ok(s.photos.every((u: string) => /^\/api\/files\/.+\.png$/.test(u)));
  await save(d, "Cutting", { photos: [s.photos[0]] }); // an existing photo is kept as it is, the other one removed
  assert.deepEqual(stageOf(await fresh(d), "Cutting").photos, [s.photos[0]]);
  await assert.rejects(save(d, "Cutting", { photos: [PNG, PNG, PNG, PNG] }), /up to 3 photos/);
  await assert.rejects(save(d, "Cutting", { photos: ["data:text/html;base64,PHNjcmlwdD4="] }), /JPG, PNG or WebP/);
});

test("a finished design reaches stock with its photo, notes and cost per piece", { skip }, async () => {
  const d = await newDesign({ photo: PNG, description: "Block print, 2 colours" });
  await save(d, "Cutting", { supplierId: sup, qty: 100, rate: 5 });
  await save(d, "Printer", { supplierId: sup, qty: 50, rate: 10 });
  for (const s of (await fresh(d)).stages.filter((x: any) => x.required && !x.final)) await designs.confirmStage(String(d.id), s.id, U);
  await designs.finalize(String(d.id), 80, U);
  const item = (await StockItem.findOne({ designNo: d.no }))!;
  assert.equal(item.qty, 80);
  assert.equal(item.purchaseRate, 12.5, "1000 spent on the design, divided over 80 pieces");
  assert.match(item.photo, /^\/api\/files\//);
  assert.equal(item.notes, "Block print, 2 colours");
});

test("a bill keeps its own copy of the item's photo, so it can be printed with pictures later", { skip }, async () => {
  const item = await makeItem(10, { photo: PNG });
  const photo = (await StockItem.findById(item))!.photo;
  assert.match(photo, /^\/api\/files\//);
  const inv = await makeInvoice(await makeCustomer(), [{ itemId: item, qty: 1 }]);
  assert.equal((await invoices.get(inv.id)).items[0].photo, photo);
});
