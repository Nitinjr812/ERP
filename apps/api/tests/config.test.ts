import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("missing settings give a readable 500 message instead of crashing the server", () => {
  // minimal environment on purpose: no MONGODB_URI, no JWT_SECRET
  const out = execFileSync(process.execPath, ["--import", "tsx", "tests/fixtures/no-env.ts"], { env: { PATH: process.env.PATH ?? "" }, encoding: "utf8", cwd: process.cwd() });
  const r = JSON.parse(out.trim().split("\n").pop()!);
  assert.equal(r.status, 500);
  assert.match(r.body, /Server is not configured/);
  assert.match(r.body, /MONGODB_URI/);
  assert.match(r.body, /JWT_SECRET/);
});
test("a too-short JWT_SECRET is named, and its value is never echoed back", () => {
  const out = execFileSync(process.execPath, ["--import", "tsx", "tests/fixtures/no-env.ts"], { env: { PATH: process.env.PATH ?? "", MONGODB_URI: "mongodb://x/y", JWT_SECRET: "short-secret-value" }, encoding: "utf8", cwd: process.cwd() });
  const r = JSON.parse(out.trim().split("\n").pop()!);
  assert.equal(r.status, 500);
  assert.match(r.body, /JWT_SECRET must be at least 32 characters/);
  assert.doesNotMatch(r.body, /short-secret-value/);
  assert.doesNotMatch(r.body, /mongodb:\/\/x\/y/);
});
