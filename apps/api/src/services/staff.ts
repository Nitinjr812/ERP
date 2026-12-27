import bcrypt from "bcryptjs";
import { Attendance, Employee, User } from "../models.js";
import { ROLES, type Role } from "../access.js";
import { tx } from "../db.js";
import { fail, type Actor } from "../http.js";
import { act, checkPassword, checkUsername, normName } from "./admin.js";

const TZ = "Asia/Kolkata"; // attendance days follow Indian time (no daylight saving, so +05:30 all year)
export const STATUSES = ["present", "absent", "half_day", "leave"] as const;
type Status = (typeof STATUSES)[number];
export const todayStr = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const validDate = (s: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !isNaN(+d) && d.toISOString().slice(0, 10) === s; };
const monthOk = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const atTime = (date: string, hhmm: string) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) fail("Enter times as HH:MM, for example 09:30.");
  return new Date(`${date}T${hhmm}:00+05:30`);
};
const rec = (a: any) => (a ? { status: a.status, inAt: a.inAt, outAt: a.outAt, note: a.note, source: a.source, markedBy: a.markedBy } : null);

/** A login for an employee: factory staff sign in with a username, so no email is needed. Only a Super Admin may pick a role other than Staff. */
function loginRole(actor: Actor, wanted?: string): Role {
  return actor.role === "Super Admin" && wanted && wanted !== "Super Admin" && ROLES.includes(wanted as Role) ? (wanted as Role) : "Staff";
}

export const employees = {
  async list() {
    const rows = await Employee.find().sort({ name: 1 });
    const ids = rows.map((e: any) => e.userId).filter(Boolean);
    const us = new Map((await User.find({ _id: { $in: ids } })).map((u: any) => [String(u._id), u]));
    return rows.map((e: any) => {
      const u: any = e.userId ? us.get(e.userId) : undefined;
      return { ...e.toJSON(), login: u ? { username: u.username, email: u.email, role: u.role, active: u.active } : null };
    });
  },
  async create(v: { name: string; phone?: string; designation?: string; joinDate?: string; notes?: string; login?: { username: string; password: string; role?: string } }, actor: Actor) {
    if (v.joinDate && !validDate(v.joinDate)) fail("Enter a valid joining date.");
    const e = await tx(async (session) => {
      let userId: string | undefined;
      if (v.login) {
        const username = normName(v.login.username);
        checkUsername(username); checkPassword(v.login.password);
        if (await User.exists({ username })) fail("That username is already taken.", 409);
        const [u] = await User.create([{ name: v.name.trim(), username, role: loginRole(actor, v.login.role), branchId: actor.branchId, passwordHash: await bcrypt.hash(v.login.password, 10), active: true, createdAt: new Date() }], { session });
        userId = String(u._id);
      }
      const [row] = await Employee.create([{ name: v.name.trim(), phone: v.phone?.trim() || undefined, designation: v.designation?.trim() || undefined, joinDate: v.joinDate ? new Date(v.joinDate) : undefined, notes: v.notes?.trim() || undefined, active: true, userId, createdAt: new Date() }], { session });
      return row;
    });
    await act(actor, `Added employee ${v.name}${v.login ? " with a login" : ""}`);
    return e.toJSON();
  },
  async update(id: string, v: { name: string; phone?: string; designation?: string; joinDate?: string; notes?: string; active: boolean }, actor: Actor) {
    const e = await Employee.findById(id);
    if (!e) fail("Employee not found.", 404);
    if (v.joinDate && !validDate(v.joinDate)) fail("Enter a valid joining date.");
    Object.assign(e, { name: v.name.trim(), phone: v.phone?.trim() || undefined, designation: v.designation?.trim() || undefined, joinDate: v.joinDate ? new Date(v.joinDate) : undefined, notes: v.notes?.trim() || undefined });
    const changed = e.active !== v.active;
    e.active = v.active;
    await e.save();
    // Someone who has left must not be able to sign in; coming back switches the login on again.
    if (changed && e.userId) await User.updateOne({ _id: e.userId, role: { $ne: "Super Admin" } }, { $set: { active: v.active } });
    await act(actor, `${changed ? (v.active ? "Reactivated" : "Deactivated") : "Updated"} employee ${e.name}`);
  },
  /** Creates the login for an employee who has none, or sets a new password for the existing one. */
  async setLogin(id: string, v: { username?: string; password: string; role?: string }, actor: Actor) {
    const e = await Employee.findById(id);
    if (!e) fail("Employee not found.", 404);
    checkPassword(v.password);
    if (e.userId) {
      const u = await User.findById(e.userId);
      if (!u) fail("This employee's login could not be found.", 404);
      if (u.role !== "Staff" && actor.role !== "Super Admin") fail("Only a Super Admin can change the password of this account.", 403);
      u.passwordHash = await bcrypt.hash(v.password, 10); await u.save();
      await act(actor, `Set a new password for employee ${e.name}`);
      return;
    }
    if (!v.username) fail("Choose a username for this employee's login.");
    const username = normName(v.username!);
    checkUsername(username);
    if (await User.exists({ username })) fail("That username is already taken.", 409);
    const u = await User.create({ name: e.name, username, role: loginRole(actor, v.role), branchId: actor.branchId, passwordHash: await bcrypt.hash(v.password, 10), active: e.active, createdAt: new Date() });
    e.userId = String(u._id); await e.save();
    await act(actor, `Created a login for employee ${e.name}`);
  },
};

function summarize(records: any[]) {
  const by = new Map<string, { present: number; halfDay: number; absent: number; leave: number }>();
  for (const r of records) {
    const s = by.get(r.employeeId) ?? { present: 0, halfDay: 0, absent: 0, leave: 0 };
    if (r.status === "present") s.present++; else if (r.status === "half_day") s.halfDay++; else if (r.status === "absent") s.absent++; else if (r.status === "leave") s.leave++;
    by.set(r.employeeId, s);
  }
  return [...by.entries()].map(([employeeId, s]) => ({ employeeId, ...s, payableDays: s.present + s.halfDay * 0.5 }));
}

export const attendance = {
  /** The register for one day: every active employee with their mark (or none yet). */
  async day(date: string) {
    if (!validDate(date)) fail("Choose a valid date.");
    const [emps, recs] = await Promise.all([Employee.find().sort({ name: 1 }), Attendance.find({ date })]);
    const byEmp = new Map(recs.map((r: any) => [r.employeeId, r]));
    const rows = emps.filter((e: any) => e.active || byEmp.has(String(e._id))).map((e: any) => ({ employeeId: String(e._id), name: e.name, designation: e.designation, phone: e.phone, active: e.active, record: rec(byEmp.get(String(e._id))) }));
    return { date, today: todayStr(), rows };
  },
  async saveDay(date: string, entries: { employeeId: string; status: Status | null; inTime?: string; outTime?: string; note?: string }[], actor: Actor) {
    if (!validDate(date)) fail("Choose a valid date.");
    if (date > todayStr()) fail("You can't mark attendance for a future date.");
    if (!entries.length) fail("Nothing to save.");
    const ids = [...new Set(entries.map((e) => e.employeeId))];
    const found = await Employee.find({ _id: { $in: ids } });
    if (found.length !== ids.length) fail("One of these employees was not found in this branch.", 404);
    for (const en of entries) {
      if (en.status !== null && !STATUSES.includes(en.status)) fail("Choose Present, Absent, Half day or Leave.");
      if (en.outTime && !en.inTime) fail("Enter the in-time before the out-time.");
    }
    for (const en of entries) {
      if (en.status === null) { await Attendance.deleteOne({ employeeId: en.employeeId, date }); continue; }
      const set: Record<string, unknown> = { status: en.status, note: en.note?.trim() || undefined, markedBy: actor.name, source: "manager", updatedAt: new Date() };
      const unset: Record<string, 1> = {};
      if (en.status === "absent" || en.status === "leave") { unset.inAt = 1; unset.outAt = 1; }
      else {
        if (en.inTime) set.inAt = atTime(date, en.inTime); // times are only touched when given, so a self check-in time is never wiped by accident
        if (en.outTime) { set.outAt = atTime(date, en.outTime); if ((set.outAt as Date) <= (set.inAt as Date)) fail("Out-time must be after in-time."); }
      }
      if (!set.note) { delete set.note; unset.note = 1; }
      await Attendance.findOneAndUpdate({ employeeId: en.employeeId, date }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { upsert: true });
    }
    await act(actor, `Marked attendance for ${date} (${entries.length} ${entries.length === 1 ? "employee" : "employees"})`);
  },
  async month(month: string) {
    if (!monthOk(month)) fail("Choose a valid month.");
    const [emps, recs] = await Promise.all([Employee.find().sort({ name: 1 }), Attendance.find({ date: { $gte: `${month}-01`, $lte: `${month}-31` } }).sort({ date: 1 })]);
    const has = new Set(recs.map((r: any) => r.employeeId));
    return {
      month, today: todayStr(),
      employees: emps.filter((e: any) => e.active || has.has(String(e._id))).map((e: any) => ({ id: String(e._id), name: e.name, designation: e.designation, active: e.active })),
      records: recs.map((r: any) => ({ employeeId: r.employeeId, date: r.date, ...rec(r) })),
      summary: summarize(recs),
    };
  },
  /** For an employee who signs in: their own month and today's mark. */
  async me(month: string, actor: Actor) {
    if (!monthOk(month)) fail("Choose a valid month.");
    const e = await Employee.findOne({ userId: actor.id });
    if (!e) return { linked: false as const };
    const recs = await Attendance.find({ employeeId: String(e._id), date: { $gte: `${month}-01`, $lte: `${month}-31` } }).sort({ date: 1 });
    const today = todayStr();
    return { linked: true as const, employee: { id: String(e._id), name: e.name, designation: e.designation, active: e.active }, today, todayRecord: rec(recs.find((r: any) => r.date === today)) ?? rec(await Attendance.findOne({ employeeId: String(e._id), date: today })), records: recs.map((r: any) => ({ date: r.date, ...rec(r) })), summary: summarize(recs)[0] ?? { present: 0, halfDay: 0, absent: 0, leave: 0, payableDays: 0 } };
  },
  /** The time is taken from the server clock, not from the phone, so it can't be typed in or faked by changing the device time. */
  async checkIn(actor: Actor) {
    const e = await Employee.findOne({ userId: actor.id });
    if (!e) fail("Your login is not linked to an employee record. Ask your manager.");
    if (!e!.active) fail("Your employee record is switched off.", 403);
    const date = todayStr(), cur = await Attendance.findOne({ employeeId: String(e!._id), date });
    if (cur?.inAt) fail("You have already checked in today.");
    if (cur?.status === "leave") fail("You are marked on leave today. Ask your manager if this is wrong.");
    const set: Record<string, unknown> = { inAt: new Date(), markedBy: actor.name, source: "self", updatedAt: new Date() };
    if (!cur || cur.status === "absent") set.status = "present"; // a manager's half-day mark is kept
    await Attendance.findOneAndUpdate({ employeeId: String(e!._id), date }, { $set: set }, { upsert: true });
    return attendance.me(date.slice(0, 7), actor);
  },
  async checkOut(actor: Actor) {
    const e = await Employee.findOne({ userId: actor.id });
    if (!e) fail("Your login is not linked to an employee record. Ask your manager.");
    const date = todayStr(), cur = await Attendance.findOne({ employeeId: String(e!._id), date });
    if (!cur?.inAt) fail("Check in first.");
    if (cur!.outAt) fail("You have already checked out today.");
    cur!.outAt = new Date(); cur!.updatedAt = new Date();
    await cur!.save();
    return attendance.me(date.slice(0, 7), actor);
  },
};
