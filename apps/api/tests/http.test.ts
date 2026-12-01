// End-to-end over real HTTP: login cookie, validation, permissions, uploads and a full business flow.
import "./env.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers.js";
import defaultApp, { app } from "../src/app.js";
import { seed } from "../src/seed.js";

const skip = !dbReady;
let server: Server, base = "";
before(async () => {
  if (skip) return;
  await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  server = app.listen(0); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
after(async () => { server?.close(); await closeDb(); });

/** A tiny browser: keeps the session cookie between calls. */
function browser() {
  let cookie = "";
  const call = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = sc.startsWith("erp_session=;") || /Expires=Thu, 01 Jan 1970/.test(sc) ? "" : sc.split(";")[0];
    const text = await r.text();
    let data: any; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers, raw: sc ?? "" };
  };
  return { get: (u: string) => call("GET", u), post: (u: string, b?: unknown) => call("POST", u, b ?? {}), put: (u: string, b: unknown) => call("PUT", u, b), del: (u: string) => call("DELETE", u) };
}
const boss = browser();
const today = () => new Date().toISOString();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const ids: Record<string, any> = {};

test("the app is the default export (that is how Vercel finds it)", { skip }, () => { assert.equal(defaultApp, app); });
test("health is public; everything else needs a session", { skip }, async () => {
  const anon = browser();
  assert.equal((await anon.get("/health")).status, 200);
  for (const u of ["/customers", "/designs", "/stock", "/invoices", "/users", "/reports/data", "/dashboard"]) assert.equal((await anon.get(u)).status, 401, u);
});
test("login: wrong password refused, right one sets an HttpOnly cookie", { skip }, async () => {
  const bad = await browser().post("/auth/login", { email: "boss@test.local", password: "nope" });
  assert.equal(bad.status, 401);
  assert.doesNotMatch(JSON.stringify(bad.data), /Secret123|hash/i);
  const ok = await boss.post("/auth/login", { email: "boss@test.local", password: "Secret123" });
  assert.equal(ok.status, 200);
  assert.match(ok.raw, /HttpOnly/i);
  assert.equal(JSON.stringify(ok.data).includes("passwordHash"), false);
  const me = await boss.get("/auth/me");
  assert.deepEqual([me.status, me.data.role], [200, "Super Admin"]);
});
test("customers: validation, create, list, profile", { skip }, async () => {
  assert.equal((await boss.post("/customers", { name: "A", phone: "abc" })).status, 400);
  const c = await boss.post("/customers", { name: "Ramesh Textiles", phone: "9876543210", city: "Jaipur" });
  assert.equal(c.status, 200); ids.cust = c.data.id;
  assert.equal((await boss.get("/customers")).data.length, 1);
  const prof = (await boss.get(`/customers/${ids.cust}`)).data;
  assert.equal(prof.customer.name, "Ramesh Textiles");
  assert.deepEqual([prof.invoices.length, prof.totals.totalSales], [0, 0]);
  assert.equal((await boss.get("/customers/not-an-id")).status, 404);
});
test("supplier + categories", { skip }, async () => {
  const cats = await boss.get("/supplier-categories");
  assert.ok(cats.data.length >= 5, "seeded categories");
  const s = await boss.post("/suppliers", { name: "Balaji Cutting Works", phone: "9812345678", category: "Cutting" });
  assert.equal(s.status, 200); ids.sup = s.data.id;
});
test("design: auto number, stage ledger without duplicates, complete in order, final stock once", { skip }, async () => {
  const d = await boss.post("/designs", { name: "Floral Print", qty: 100 });
  assert.equal(d.status, 200); ids.design = d.data.id;
  assert.equal(d.data.no, "D-1001");
  const full = (await boss.get(`/designs/${ids.design}`)).data;
  assert.equal(full.stages.length, 10);
  const stage = (n: string) => full.stages.find((s: any) => s.name === n);
  const putCutting = (rate: number) => boss.put(`/designs/${ids.design}/stages/${stage("Cutting").id}`, { status: "In Progress", required: true, supplierId: ids.sup, qty: 100, rate });
  assert.equal((await putCutting(5)).status, 200);
  assert.equal((await putCutting(6)).status, 200);
  const sup = (await boss.get(`/suppliers/${ids.sup}`)).data;
  const ledger = sup.ledger ?? sup.work ?? sup.entries;
  assert.ok(Array.isArray(ledger), `supplier profile has a ledger array, got keys: ${Object.keys(sup)}`);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].amount, 600);
  assert.equal((await boss.post(`/designs/${ids.design}/stages/${stage("Printer").id}/confirm`)).status, 400); // out of order
  assert.equal((await boss.post(`/designs/${ids.design}/final-stock`, { qty: 100 })).status, 400); // not ready
  for (const s of full.stages.filter((x: any) => x.required && !x.final)) assert.equal((await boss.post(`/designs/${ids.design}/stages/${s.id}/confirm`)).status, 200, s.name);
  assert.equal((await boss.post(`/designs/${ids.design}/final-stock`, { qty: 95 })).status, 200);
  assert.equal((await boss.post(`/designs/${ids.design}/final-stock`, { qty: 95 })).status, 409);
  assert.equal((await boss.get(`/designs/${ids.design}`)).data.status, "achieved");
  const items = (await boss.get("/stock")).data.filter((i: any) => i.designNo === "D-1001");
  assert.equal(items.length, 1); assert.equal(items[0].qty, 95); ids.item = items[0].id;
});
test("photos: validated, stored privately, served only to signed-in users", { skip }, async () => {
  const d = await boss.post("/designs", { name: "Photo Test", qty: 10 });
  const bad = await boss.post(`/designs/${d.data.id}/photos`, { photo: "data:image/png;base64,AAAA" });
  assert.equal(bad.status, 400);
  const evil = await boss.post(`/designs/${d.data.id}/photos`, { photo: "data:text/html;base64,PHNjcmlwdD4=" });
  assert.equal(evil.status, 400);
  const ok = await boss.post(`/designs/${d.data.id}/photos`, { photo: PNG });
  assert.equal(ok.status, 200);
  const url = (await boss.get(`/designs/${d.data.id}`)).data.photos?.[0] ?? ok.data.photos?.[0];
  assert.match(String(url), /^\/api\/files\/[\w-]+\.png$/);
  const r = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`);
  assert.equal(r.status, 401);
  const img = await boss.get(url.replace("/api", ""));
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/png");
  assert.equal(img.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await boss.get("/files/does-not-exist.png")).status, 404);
});
test("billing: draft -> confirm -> pay -> return, with stock following each step", { skip }, async () => {
  const inv = await boss.post("/invoices", { customerId: ids.cust, date: today(), items: [{ itemId: ids.item, qty: 10, rate: 100, discount: 0 }] });
  assert.equal(inv.status, 200, JSON.stringify(inv.data)); ids.inv = inv.data.id;
  assert.match(inv.data.no, /^INV-\d{4}-0001$/);
  assert.equal((await boss.get("/stock")).data.find((i: any) => i.id === ids.item).qty, 95);
  assert.equal((await boss.post(`/invoices/${ids.inv}/payments`, { amount: 100, date: today(), method: "Cash" })).status, 400); // draft
  assert.equal((await boss.post(`/invoices/${ids.inv}/confirm`)).status, 200);
  assert.equal((await boss.post(`/invoices/${ids.inv}/confirm`)).status, 200); // again: no double deduction
  assert.equal((await boss.get("/stock")).data.find((i: any) => i.id === ids.item).qty, 85);
  assert.equal((await boss.post(`/invoices/${ids.inv}/payments`, { amount: 2000, date: today(), method: "UPI" })).status, 400);
  assert.equal((await boss.post(`/invoices/${ids.inv}/payments`, { amount: 400, date: today(), method: "UPI" })).status, 200);
  assert.equal((await boss.post(`/invoices/${ids.inv}/returns`, { lines: [{ itemId: ids.item, qty: 2 }] })).status, 200);
  const g = (await boss.get(`/invoices/${ids.inv}`)).data;
  assert.deepEqual([g.payStatus, g.outstanding], ["Partially Paid", 400]);
  assert.equal((await boss.post(`/invoices/${ids.inv}/cancel`)).status, 400); // has payments
  assert.equal((await boss.get("/stock")).data.find((i: any) => i.id === ids.item).qty, 87);
});
test("dashboard, reports, activity, settings and stock movements all respond with real numbers", { skip }, async () => {
  const dash = await boss.get("/dashboard"); assert.equal(dash.status, 200);
  const rep = await boss.get("/reports/data"); assert.equal(rep.status, 200);
  assert.equal((await boss.get("/activity")).status, 200);
  assert.ok((await boss.get("/activity")).data.length > 5);
  assert.equal((await boss.get("/settings")).status, 200);
  assert.ok((await boss.get("/stock-movements")).data.some((m: any) => m.type === "production"));
});
test("permissions are enforced on the server, not just hidden in the UI", { skip }, async () => {
  const mk = await boss.post("/users", { name: "Sita Staff", email: "sita@test.local", role: "Staff", password: "Staff1234", branchId: (await boss.get("/branches")).data[0].id });
  assert.equal(mk.status, 200);
  const staff = browser();
  assert.equal((await staff.post("/auth/login", { email: "sita@test.local", password: "Staff1234" })).status, 200);
  assert.equal((await staff.get("/customers")).status, 200); // can read
  assert.equal((await staff.get("/users")).status, 403);
  assert.equal((await staff.post("/users", { name: "Eve", email: "eve@test.local", role: "Super Admin", password: "Evil12345" })).status, 403);
  assert.equal((await staff.put("/settings", { lowStockDefault: 1 })).status, 403);
  assert.equal((await staff.post(`/invoices/${ids.inv}/cancel`)).status, 403);
  assert.equal((await staff.del(`/customers/${ids.cust}`)).status, 403);
  assert.equal((await staff.get("/activity")).status, 403);
  // deactivating the user locks them out immediately
  const list = (await boss.get("/users")).data; const sita = list.find((u: any) => u.email === "sita@test.local");
  assert.equal((await boss.put(`/users/${sita.id}`, { name: sita.name, role: "Staff", active: false })).status, 200);
  assert.equal((await staff.get("/customers")).status, 401);
});
test("editing the permission matrix takes effect immediately for the next request", { skip }, async () => {
  const rules = (await boss.get("/access")).data;
  assert.ok(Array.isArray(rules["billing.cancel"]));
  const clerk = browser();
  await boss.post("/users", { name: "Clerk", email: "clerk@test.local", role: "Staff", password: "Clerk12345", branchId: (await boss.get("/branches")).data[0].id });
  await clerk.post("/auth/login", { email: "clerk@test.local", password: "Clerk12345" });
  assert.equal((await clerk.put("/access", rules)).status, 403); // only Super Admin edits permissions
  assert.equal((await clerk.post("/customers", { name: "Walk In", phone: "9000000000" })).status, 200);
  const next = { ...rules, "customers.delete": [...rules["customers.delete"], "Staff"] };
  assert.equal((await boss.put("/access", next)).status, 200);
  const c = (await clerk.post("/customers", { name: "Temp Customer", phone: "9000000001" })).data;
  assert.equal((await clerk.del(`/customers/${c.id}`)).status, 200); // newly allowed
  assert.equal((await boss.put("/access", rules)).status, 200); // put it back
  const c2 = (await clerk.post("/customers", { name: "Temp Two", phone: "9000000002" })).data;
  assert.equal((await clerk.del(`/customers/${c2.id}`)).status, 403);
});
test("the last Super Admin can't be removed or demoted", { skip }, async () => {
  const me = (await boss.get("/auth/me")).data;
  const r = await boss.put(`/users/${me.id}`, { name: "Boss", role: "Manager", active: true });
  assert.equal(r.status, 400);
  const r2 = await boss.put(`/users/${me.id}`, { name: "Boss", role: "Super Admin", active: false });
  assert.equal(r2.status, 400);
});
test("change password needs the current one; logout ends the session", { skip }, async () => {
  assert.equal((await boss.post("/auth/change-password", { current: "wrong", next: "NewSecret123" })).status, 400);
  assert.equal((await boss.post("/auth/logout")).status, 200);
  assert.equal((await boss.get("/auth/me")).status, 401);
});
