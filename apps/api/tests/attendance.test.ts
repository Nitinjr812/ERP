// Employees, their logins, and attendance (marked by managers, or checked in by the employees themselves).
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers";
import { browser, startApp } from "./client";
import { seed } from "../src/seed";

const skip = !dbReady;
let server: Server, base = "", A = "";
let boss: ReturnType<typeof browser>, mgr: ReturnType<typeof browser>, ravi: ReturnType<typeof browser>;
const emp: Record<string, string> = {};
const TODAY = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const D1 = "2025-12-01", D2 = "2025-12-02", D3 = "2025-12-03";

before(async () => {
  if (skip) return;
  A = await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  ({ server, base } = startApp());
  boss = browser(base); mgr = browser(base); ravi = browser(base);
  await boss.login("boss@test.local", "Secret123");
  await boss.post("/users", { name: "Manager A", username: "mgra", role: "Manager", password: "Mgr12345", branchId: A });
  assert.equal((await mgr.login("mgra", "Mgr12345")).status, 200);
});
after(async () => { server?.close(); await closeDb(); });

test("a manager adds employees; an employee can get a username login (no email needed)", { skip }, async () => {
  const r = await mgr.post("/employees", { name: "Ravi Kumar", phone: "9876500001", designation: "Cutting master", login: { username: "ravi1", password: "Ravi12345" } });
  assert.equal(r.status, 200); emp.ravi = r.data.id;
  const s = await mgr.post("/employees", { name: "Sita Devi", phone: "9876500002", designation: "Stitching" });
  assert.equal(s.status, 200); emp.sita = s.data.id;
  const list = (await mgr.get("/employees")).data;
  assert.equal(list.length, 2);
  assert.equal(list.find((e: any) => e.name === "Ravi Kumar").login.username, "ravi1");
  assert.equal(list.find((e: any) => e.name === "Sita Devi").login, null);
  assert.equal((await mgr.post("/employees", { name: "Dup", login: { username: "RAVI1", password: "Dup12345" } })).status, 409);
  assert.equal((await mgr.post("/employees", { name: "Weak", login: { username: "weak1", password: "short" } })).status, 400);
  assert.equal((await mgr.post("/employees", { name: "Space", login: { username: "has space", password: "Space12345" } })).status, 400);
  assert.equal((await mgr.get("/employees")).data.length, 2, "failed attempts must not leave half-created employees behind");
});

test("the employee signs in with the username (any capitals), as Staff, inside the branch", { skip }, async () => {
  assert.equal((await browser(base).login("ravi1", "wrong-pass1")).status, 401);
  assert.equal((await ravi.login("RAVI1", "Ravi12345")).status, 200);
  const me = (await ravi.get("/auth/me")).data;
  assert.deepEqual([me.role, me.username, me.branchName], ["Staff", "ravi1", "Test Branch"]);
  assert.equal((await ravi.get("/employees")).status, 403);
  assert.equal((await ravi.get(`/attendance?date=${D1}`)).status, 403);
  assert.equal((await ravi.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present" }] })).status, 403);
});

test("the daily register: mark, change, clear; future days and bad input refused", { skip }, async () => {
  const day0 = (await mgr.get(`/attendance?date=${D1}`)).data;
  assert.equal(day0.rows.length, 2);
  assert.ok(day0.rows.every((r: any) => r.record === null));
  const ok = await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present", inTime: "09:30", outTime: "18:00", note: "On time" }, { employeeId: emp.sita, status: "absent" }] });
  assert.equal(ok.status, 200);
  const day1 = (await mgr.get(`/attendance?date=${D1}`)).data.rows;
  const r1 = day1.find((r: any) => r.employeeId === emp.ravi).record;
  assert.deepEqual([r1.status, r1.note, r1.source], ["present", "On time", "manager"]);
  assert.equal(new Date(r1.inAt).toISOString(), "2025-12-01T04:00:00.000Z"); // 09:30 Indian time
  assert.equal(day1.find((r: any) => r.employeeId === emp.sita).record.status, "absent");

  await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.sita, status: "leave" }] }); // changed her mind
  assert.equal((await mgr.get(`/attendance?date=${D1}`)).data.rows.find((r: any) => r.employeeId === emp.sita).record.status, "leave");
  await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.sita, status: null }] }); // cleared
  assert.equal((await mgr.get(`/attendance?date=${D1}`)).data.rows.find((r: any) => r.employeeId === emp.sita).record, null);

  const tomorrow = new Date(Date.now() + 36 * 3600e3).toISOString().slice(0, 10);
  assert.equal((await mgr.put("/attendance", { date: tomorrow, entries: [{ employeeId: emp.ravi, status: "present" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "sleeping" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present", outTime: "18:00" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present", inTime: "18:00", outTime: "09:00" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present", inTime: "9.30" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: "2025-13-45", entries: [{ employeeId: emp.ravi, status: "present" }] })).status, 400, "a month that does not exist must be a clean 400, not a server error");
  assert.equal((await mgr.put("/attendance", { date: "2025-02-30", entries: [{ employeeId: emp.ravi, status: "present" }] })).status, 400);
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: "64b0000000000000000000aa", status: "present" }] })).status, 404);
});

test("monthly summary: present, half days, absences, leave and payable days", { skip }, async () => {
  await mgr.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present" }, { employeeId: emp.sita, status: "half_day" }] });
  await mgr.put("/attendance", { date: D2, entries: [{ employeeId: emp.ravi, status: "half_day" }, { employeeId: emp.sita, status: "present" }] });
  await mgr.put("/attendance", { date: D3, entries: [{ employeeId: emp.ravi, status: "absent" }, { employeeId: emp.sita, status: "leave" }] });
  const m = (await mgr.get("/attendance/month?month=2025-12")).data;
  assert.equal(m.records.length, 6);
  const sum = (id: string) => m.summary.find((s: any) => s.employeeId === id);
  assert.deepEqual([sum(emp.ravi).present, sum(emp.ravi).halfDay, sum(emp.ravi).absent, sum(emp.ravi).payableDays], [1, 1, 1, 1.5]);
  assert.deepEqual([sum(emp.sita).present, sum(emp.sita).halfDay, sum(emp.sita).leave, sum(emp.sita).payableDays], [1, 1, 1, 1.5]);
  assert.equal((await mgr.get("/attendance/month?month=2025-13")).status, 400);
  assert.equal((await mgr.get("/attendance/month?month=2025-11")).data.records.length, 0);
});

test("self check-in and check-out: server time, once a day, in the right order", { skip }, async () => {
  const me0 = (await ravi.get("/attendance/me")).data;
  assert.deepEqual([me0.linked, me0.todayRecord], [true, null]);
  assert.equal((await ravi.post("/attendance/check-out")).status, 400); // not in yet
  const before = Date.now();
  const inn = await ravi.post("/attendance/check-in");
  assert.equal(inn.status, 200);
  const t = inn.data.todayRecord;
  assert.deepEqual([t.status, t.source], ["present", "self"]);
  assert.ok(Math.abs(new Date(t.inAt).getTime() - before) < 15_000, "check-in time comes from the server clock");
  assert.equal((await ravi.post("/attendance/check-in")).status, 400);
  const out = await ravi.post("/attendance/check-out");
  assert.equal(out.status, 200); assert.ok(out.data.todayRecord.outAt);
  assert.equal((await ravi.post("/attendance/check-out")).status, 400);
  const row = (await mgr.get(`/attendance?date=${TODAY()}`)).data.rows.find((r: any) => r.employeeId === emp.ravi);
  assert.deepEqual([row.record.status, row.record.source], ["present", "self"]);
  assert.ok(row.record.inAt && row.record.outAt);
  assert.equal((await ravi.get("/attendance/me")).data.summary.present, 1);
});

test("check-in respects leave, and needs a login that is linked to an employee", { skip }, async () => {
  const m = await mgr.post("/employees", { name: "Mohan Lal", login: { username: "mohan1", password: "Mohan12345" } });
  const mohan = browser(base); await mohan.login("mohan1", "Mohan12345");
  await mgr.put("/attendance", { date: TODAY(), entries: [{ employeeId: m.data.id, status: "leave" }] });
  const r = await mohan.post("/attendance/check-in");
  assert.equal(r.status, 400); assert.match(r.data.error, /leave/i);
  // a user with no employee record
  await boss.post("/users", { name: "Desk User", username: "desk1", role: "Staff", password: "Desk12345", branchId: A });
  const desk = browser(base); await desk.login("desk1", "Desk12345");
  assert.deepEqual((await desk.get("/attendance/me")).data, { linked: false });
  assert.equal((await desk.post("/attendance/check-in")).status, 400);
});

test("a manager's half-day mark is kept when the employee checks in", { skip }, async () => {
  const h = await mgr.post("/employees", { name: "Hari Om", login: { username: "hari1", password: "Hari12345" } });
  await mgr.put("/attendance", { date: TODAY(), entries: [{ employeeId: h.data.id, status: "half_day" }] });
  const hari = browser(base); await hari.login("hari1", "Hari12345");
  const r = await hari.post("/attendance/check-in");
  assert.equal(r.data.todayRecord.status, "half_day");
  assert.ok(r.data.todayRecord.inAt);
});

test("employees who leave can't sign in; logins can be created and passwords reset", { skip }, async () => {
  const body = (active: boolean) => ({ name: "Ravi Kumar", phone: "9876500001", designation: "Cutting master", active });
  assert.equal((await mgr.put(`/employees/${emp.ravi}`, body(false))).status, 200);
  assert.equal((await browser(base).login("ravi1", "Ravi12345")).status, 403);
  assert.equal((await ravi.get("/customers")).status, 401, "an open session ends too");
  assert.equal((await mgr.put(`/employees/${emp.ravi}`, body(true))).status, 200);
  assert.equal((await browser(base).login("ravi1", "Ravi12345")).status, 200);

  assert.equal((await mgr.put(`/employees/${emp.sita}/login`, { password: "Sita12345" })).status, 400); // a new login needs a username
  assert.equal((await mgr.put(`/employees/${emp.sita}/login`, { username: "sita1", password: "Sita12345" })).status, 200);
  assert.equal((await browser(base).login("sita1", "Sita12345")).status, 200);
  assert.equal((await mgr.put(`/employees/${emp.ravi}/login`, { password: "Fresh12345" })).status, 200);
  assert.equal((await browser(base).login("ravi1", "Ravi12345")).status, 401);
  assert.equal((await browser(base).login("ravi1", "Fresh12345")).status, 200);
});

test("a manager can't create or take over higher-role accounts through employees", { skip }, async () => {
  const sneaky = await mgr.post("/employees", { name: "Sneaky", login: { username: "sneaky1", password: "Sneak12345", role: "Manager" } });
  assert.equal(sneaky.status, 200);
  assert.equal((await (async () => { const b = browser(base); await b.login("sneaky1", "Sneak12345"); return b.get("/auth/me"); })()).data.role, "Staff", "role choice is ignored for managers");
  const lead = await boss.post("/employees", { name: "Floor Lead", login: { username: "lead1", password: "Lead12345", role: "Accountant" } });
  assert.equal(lead.status, 200); // a Super Admin may choose
  assert.equal((await (async () => { const b = browser(base); await b.login("lead1", "Lead12345"); return b.get("/auth/me"); })()).data.role, "Accountant");
  assert.equal((await mgr.put(`/employees/${lead.data.id}/login`, { password: "Takeover123" })).status, 403);
  assert.equal((await browser(base).login("lead1", "Lead12345")).status, 200, "password unchanged");
});

test("branches keep their own staff and attendance", { skip }, async () => {
  const B = (await boss.post("/branches", { name: "Jaipur", code: "JPR" })).data.id;
  boss.useBranch(B);
  assert.deepEqual((await boss.get("/employees")).data, []);
  assert.deepEqual((await boss.get(`/attendance?date=${D1}`)).data.rows, []);
  assert.deepEqual((await boss.get("/attendance/month?month=2025-12")).data.records, []);
  const other = await boss.post("/employees", { name: "Jaipur Worker", login: { username: "ravi1", password: "Same12345" } });
  assert.equal(other.status, 409, "usernames are unique across branches, because sign-in has no branch box");
  const w = await boss.post("/employees", { name: "Jaipur Worker" });
  assert.equal((await boss.put("/attendance", { date: D1, entries: [{ employeeId: w.data.id, status: "present" }] })).status, 200);
  // branch A cannot mark or see the Jaipur worker
  assert.equal((await mgr.put("/attendance", { date: D1, entries: [{ employeeId: w.data.id, status: "present" }] })).status, 404);
  assert.equal((await mgr.put(`/employees/${w.data.id}`, { name: "Hijacked", active: true })).status, 404);
  assert.ok(!(await mgr.get("/employees")).data.some((e: any) => e.name.startsWith("Jaipur")));
  assert.equal((await mgr.get("/attendance/month?month=2025-12")).data.records.filter((r: any) => r.employeeId === w.data.id).length, 0);
});

test("an Accountant can view employees and attendance but not change them", { skip }, async () => {
  await boss.post("/users", { name: "Acct", username: "acct1", role: "Accountant", password: "Acct12345", branchId: A });
  const acct = browser(base); await acct.login("acct1", "Acct12345");
  assert.equal((await acct.get("/employees")).status, 200);
  assert.equal((await acct.get(`/attendance?date=${D1}`)).status, 200);
  assert.equal((await acct.put("/attendance", { date: D1, entries: [{ employeeId: emp.ravi, status: "present" }] })).status, 403);
  assert.equal((await acct.post("/employees", { name: "Nope" })).status, 403);
});
