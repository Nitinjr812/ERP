// Sessions, forgotten passwords, changing a password, and getting back in when the admin password is lost.
import "./env";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import type { Server } from "node:http";
import { closeDb, dbReady, resetDb } from "./helpers";
import { browser, startApp } from "./client";
import { seed } from "../src/seed";
import { setMailForTests } from "../src/mail";
import { setTestBranch } from "../src/context";
import { setPasswordFor } from "../src/set-password";
import { User } from "../src/models";

const skip = !dbReady;
let server: Server, base = "", A = "";
let boss: ReturnType<typeof browser>;
const sent: any[] = [];
const fake = nodemailer.createTransport({ jsonTransport: true });
const origSend = fake.sendMail.bind(fake);
(fake as any).sendMail = async (m: any) => { const r = await origSend(m); sent.push(m); return r; };

before(async () => {
  if (skip) return;
  A = await resetDb();
  await seed("boss@test.local", "Secret123", "Boss");
  ({ server, base } = startApp());
  boss = browser(base);
  await boss.login("boss@test.local", "Secret123");
  await boss.post("/users", { name: "Mgr", email: "mgr@test.local", role: "Manager", password: "Mgr12345", branchId: A });
  await boss.post("/users", { name: "Ravi", username: "ravi1", role: "Staff", password: "Ravi12345", branchId: A });
});
after(async () => { setMailForTests(null); server?.close(); await closeDb(); });

test("signed in for 7 days of not using the app; every use renews it", { skip }, async () => {
  const r = await fetch(base + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login: "boss@test.local", password: "Secret123" }) });
  const cookie = r.headers.get("set-cookie")!;
  assert.match(cookie, /Max-Age=604800/);
  const token = cookie.split(";")[0].split("=")[1];
  const exp = (jwt.decode(token) as any).exp - (jwt.decode(token) as any).iat;
  assert.equal(exp, 7 * 24 * 3600);
  const me = await fetch(base + "/auth/me", { headers: { Cookie: `erp_session=${token}` } });
  assert.equal(me.status, 200);
  assert.match(me.headers.get("set-cookie") ?? "", /Max-Age=604800/, "the cookie is renewed on use");
});

test("someone who was away 6 days is still signed in, after 8 days they are signed out", { skip }, async () => {
  const user = (await User.findOne({ email: "boss@test.local" }))!;
  const secret = process.env.JWT_SECRET!;
  const old = (days: number) => jwt.sign({ sub: String(user._id), iat: Math.floor(Date.now() / 1000) - days * 86400 }, secret, { expiresIn: "7d" });
  assert.equal((await fetch(base + "/auth/me", { headers: { Cookie: `erp_session=${old(6)}` } })).status, 200);
  assert.equal((await fetch(base + "/auth/me", { headers: { Cookie: `erp_session=${old(8)}` } })).status, 401);
});

test("forgot password without email set up: honest answer, nothing is created", { skip }, async () => {
  setMailForTests(null);
  assert.deepEqual((await browser(base).get("/auth/options")).data, { emailReset: false });
  const r = await browser(base).post("/auth/forgot-password", { email: "mgr@test.local" });
  assert.deepEqual([r.status, r.data], [200, { emailEnabled: false }]);
  assert.equal((await User.findOne({ email: "mgr@test.local" }))!.resetHash, undefined);
});

test("forgot password with email set up: link by email, works once, then dies", { skip }, async () => {
  setMailForTests({ transport: fake, from: "Design Book <noreply@test.local>", appUrl: "https://erp.example.com" });
  assert.deepEqual((await browser(base).get("/auth/options")).data, { emailReset: true });
  sent.length = 0;
  const unknown = await browser(base).post("/auth/forgot-password", { email: "nobody@test.local" });
  const known = await browser(base).post("/auth/forgot-password", { email: "MGR@test.local" });
  assert.deepEqual([unknown.data, known.data], [{ emailEnabled: true }, { emailEnabled: true }], "same answer for unknown and known accounts");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "mgr@test.local");
  const token = /reset-password\?token=([a-f0-9]{64})/.exec(sent[0].text)![1];
  assert.match(sent[0].text, /^.*\n\nOpen this link within 30 minutes[\s\S]*https:\/\/erp\.example\.com\/reset-password\?token=/);

  const anon = browser(base);
  assert.equal((await anon.post("/auth/reset-password", { token: "x".repeat(64), password: "NewPass123" })).status, 400);
  assert.equal((await anon.post("/auth/reset-password", { token, password: "short" })).status, 400);
  setTestBranch(undefined); // like production: a public request has no signed-in branch to fall back on
  try { assert.equal((await anon.post("/auth/reset-password", { token, password: "NewPass123" })).status, 200, "the public reset route has no branch of its own"); }
  finally { setTestBranch(A); }
  assert.equal((await browser(base).login("mgr@test.local", "Mgr12345")).status, 401);
  assert.equal((await browser(base).login("mgr@test.local", "NewPass123")).status, 200);
  assert.equal((await anon.post("/auth/reset-password", { token, password: "Another123" })).status, 400, "a link works only once");
});

test("a reset link expires after 30 minutes; users with only a username get no email", { skip }, async () => {
  sent.length = 0;
  await browser(base).post("/auth/forgot-password", { email: "mgr@test.local" });
  const token = /token=([a-f0-9]{64})/.exec(sent[0].text)![1];
  await mongoose.connection.db!.collection("users").updateOne({ email: "mgr@test.local" }, { $set: { resetExpires: new Date(Date.now() - 1000) } });
  assert.equal((await browser(base).post("/auth/reset-password", { token, password: "Late12345" })).status, 400);
  sent.length = 0;
  await browser(base).post("/auth/forgot-password", { email: "ravi1" }); // a username is not an email
  assert.equal(sent.length, 0);
});

test("changing your own password: needs the current one, ends the old password", { skip }, async () => {
  const me = browser(base);
  await me.login("ravi1", "Ravi12345");
  assert.equal((await me.post("/auth/change-password", { current: "wrong-one1", next: "Fresh12345" })).status, 400);
  assert.equal((await me.post("/auth/change-password", { current: "Ravi12345", next: "weak" })).status, 400);
  assert.equal((await me.post("/auth/change-password", { current: "Ravi12345", next: "Fresh12345" })).status, 200);
  assert.equal((await browser(base).login("ravi1", "Ravi12345")).status, 401);
  assert.equal((await browser(base).login("ravi1", "Fresh12345")).status, 200);
});

test("a lost admin password is reset from the command line", { skip }, async () => {
  assert.equal(await setPasswordFor("boss@test.local", "Recovered123"), "Boss");
  assert.equal((await browser(base).login("boss@test.local", "Secret123")).status, 401);
  assert.equal((await browser(base).login("boss@test.local", "Recovered123")).status, 200);
  assert.equal(await setPasswordFor("RAVI1", "FromCli12345"), "Ravi"); // username, any capitals
  assert.equal((await browser(base).login("ravi1", "FromCli12345")).status, 200);
  await assert.rejects(setPasswordFor("boss@test.local", "weak"), /at least 8 characters/);
  await assert.rejects(setPasswordFor("ghost@test.local", "Whatever123"), /No user/);
});
