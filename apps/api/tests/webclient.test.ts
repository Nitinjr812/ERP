// Runs the REAL browser API client (apps/web/src/api) against the real server, so a mismatch between what the screens
// send/expect and what the server does is caught here and not by a user.
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers";
import { startApp } from "./client";
import { seed } from "../src/seed";

const skip = !dbReady;
const WEB = path.resolve(process.cwd(), "../web/src");
let server: Server, api: any, branchLib: any;
let cookie = "";
const realFetch = globalThis.fetch;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

before(async () => {
  if (skip) return;
  await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  let base = "";
  ({ server, base } = startApp());
  // the browser client calls relative URLs like /api/customers and keeps the session in a cookie
  (globalThis as any).window = { dispatchEvent() {}, addEventListener() {} };
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = typeof input === "string" && input.startsWith("/") ? base.replace(/\/api$/, "") + input : input;
    const r = await realFetch(url, { ...init, headers: { ...(init.headers ?? {}), ...(cookie ? { Cookie: cookie } : {}) } });
    const sc = r.headers.get("set-cookie");
    if (sc) cookie = /Expires=Thu, 01 Jan 1970/.test(sc) ? "" : sc.split(";")[0];
    return r;
  }) as typeof fetch;
  api = (await import(path.join(WEB, "api/index.ts"))).api;
  branchLib = await import(path.join(WEB, "lib/branch.ts"));
});
after(async () => { globalThis.fetch = realFetch; server?.close(); await closeDb(); });

test("branches and users, exactly as the Branches and Users screens call them", { skip }, async () => {
  const me = await api.auth.login("boss@test.local", "Secret123");
  assert.equal(me.role, "Super Admin");
  let list = await api.branches.list();
  assert.equal(list.length, 1);
  const jaipur = await api.branches.create({ name: "Jaipur", code: "jpr", city: "Jaipur", phone: undefined });
  assert.deepEqual([jaipur.code, jaipur.active], ["JPR", true]);
  list = await api.branches.list();
  assert.equal(list.length, 2);
  await api.branches.update(jaipur.id, { name: "Jaipur Unit", code: "JPR", city: "Jaipur", active: true });
  assert.equal((await api.branches.list()).find((b: any) => b.id === jaipur.id).name, "Jaipur Unit");

  await api.users.create({ name: "Jaipur Manager", username: "jpm", role: "Manager", password: "Manager123", branchId: jaipur.id });
  await api.users.create({ name: "Email Staff", email: "es@test.local", role: "Staff", password: "Staff12345", branchId: list[0].id });
  const users = await api.users.list();
  assert.equal(users.find((u: any) => u.username === "jpm").branchName, "Jaipur Unit");
  const jpm = users.find((u: any) => u.username === "jpm");
  await api.users.update(jpm.id, { name: "Jaipur Manager", role: "Manager", active: true, branchId: jaipur.id, username: "jpm" }, me.id);
  await api.users.setPassword(jpm.id, "NewManager123");
  cookie = ""; // a different person signs in
  assert.equal((await api.auth.login("JPM", "NewManager123")).role, "Manager");
  assert.equal((await api.auth.me()).branchName, "Jaipur Unit");
  assert.equal((await api.branches.list()).length, 1, "branch staff see only their own branch");
  cookie = "";
  await api.auth.login("boss@test.local", "Secret123");
});

test("the branch switcher: the header the client sends decides which branch's data comes back", { skip }, async () => {
  const [a, b] = await api.branches.list();
  branchLib.setBranchId(a.id);
  await api.customers.create({ name: "Only In A", phone: "9876543210" });
  assert.equal((await api.customers.list()).length, 1);
  branchLib.setBranchId(b.id);
  assert.equal((await api.customers.list()).length, 0);
  assert.equal((await api.dashboard.get()).stats.customers, 0);
  branchLib.setBranchId(a.id);
  assert.equal((await api.customers.list()).length, 1);
});

test("employees and attendance, as the Employees and Attendance screens call them", { skip }, async () => {
  const emp = await api.employees.create({ name: "Ravi Kumar", phone: "9876500001", designation: "Cutting", joinDate: "2025-01-15", login: { username: "ravi1", password: "Ravi12345" } });
  const sita = await api.employees.create({ name: "Sita Devi" });
  const list = await api.employees.list();
  assert.equal(list.length, 2);
  assert.equal(list.find((e: any) => e.id === emp.id).login.username, "ravi1");
  await api.employees.update(sita.id, { name: "Sita Devi", designation: "Stitching", active: true });
  await api.employees.setLogin(sita.id, { username: "sita1", password: "Sita12345" });

  const d = "2025-12-01";
  const day = await api.attendance.day(d);
  assert.equal(day.rows.length, 2);
  await api.attendance.saveDay(d, [{ employeeId: emp.id, status: "present", inTime: "09:30", outTime: "18:00", note: "ok" }, { employeeId: sita.id, status: "half_day" }]);
  const after = await api.attendance.day(d);
  assert.equal(after.rows.find((r: any) => r.employeeId === emp.id).record.status, "present");
  const month = await api.attendance.month("2025-12");
  assert.equal(month.records.length, 2);
  assert.equal(month.summary.find((s: any) => s.employeeId === sita.id).payableDays, 0.5);

  cookie = ""; // Ravi signs in on his phone
  await api.auth.login("ravi1", "Ravi12345");
  const mine = await api.attendance.me(today().slice(0, 7));
  assert.equal(mine.linked, true);
  assert.equal(mine.todayRecord, null);
  const inn = await api.attendance.checkIn();
  assert.equal(inn.todayRecord.status, "present");
  const out = await api.attendance.checkOut();
  assert.ok(out.todayRecord.outAt);
  await assert.rejects(api.attendance.checkIn(), /already checked in/i);
  await assert.rejects(api.employees.list(), /permission|allowed/i);
});

test("purchases, cash book, stock statement and design deletes, exactly as the new screens call them", { skip }, async () => {
  cookie = ""; // back to the admin
  await api.auth.login("boss@test.local", "Secret123");
  branchLib.setBranchId((await api.branches.list())[0].id);
  const iso = new Date().toISOString();
  const sup = await api.suppliers.create({ name: "Balaji", phone: "9812345678", category: "Cutting" });
  const p = await api.purchases.create({ supplierId: sup.id, date: iso, items: [{ newItem: { name: "Cloth", category: "Raw Material", unit: "meters" }, qty: 50, rate: 20 }], paid: { amount: 300, method: "UPI" } });
  assert.equal(p.total, 1000);
  assert.equal((await api.purchases.list()).length, 1);
  await api.purchases.addPayment(p.id, { amount: 700, date: iso, method: "Cash" });
  const got = await api.purchases.get(p.id);
  assert.deepEqual([got.outstanding, got.supplier.name], [0, "Balaji"]);

  const day = today();
  await api.cashbook.add({ type: "in", amount: 500, date: iso, mode: "Cash", party: "Owner", note: "Capital" });
  const cb = await api.cashbook.range(day, day);
  assert.deepEqual([cb.totalIn, cb.totalOut], [500, 1000]);
  const manual = cb.entries.find((e: any) => !e.locked);
  await api.cashbook.update(manual.id, { type: "in", amount: 600, date: iso, mode: "Cash", party: "Owner" });
  assert.equal((await api.cashbook.range(day, day)).totalIn, 600);
  await api.cashbook.remove(manual.id);
  assert.equal((await api.cashbook.range(day, day)).entries.length, 2);

  const item = (await api.stock.list()).find((i: any) => i.name === "Cloth");
  const st = await api.stock.statement(item.id);
  assert.deepEqual([st.lines.length, st.currentQty, st.valueCost], [1, 50, 1000]);
  assert.equal((await api.stock.statement(item.id, "2999-01-01")).openingQty, 50);

  const d = await api.designs.create({ name: "Temp", qty: 10 });
  const full = await api.designs.get(d.id);
  await api.designs.saveStage(d.id, full.stages[0].id, { status: "In Progress", required: true, photos: [], materials: [{ itemId: item.id, qty: 5 }] });
  assert.equal((await api.stock.list()).find((i: any) => i.name === "Cloth").qty, 45);
  await api.designs.removeStage(d.id, full.stages[0].id);
  assert.equal((await api.stock.list()).find((i: any) => i.name === "Cloth").qty, 50);
  await api.designs.remove(d.id);
  await assert.rejects(api.designs.get(d.id), /not found/i);
});
