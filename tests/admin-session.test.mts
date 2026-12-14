import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { test } from "node:test";
import { startAdminSession, validAdminSession, validPin } from "../src/lib/admin-session.ts";

test("only the configured PIN succeeds", () => {
  const dummyPin = "1234567890";
  const salt = Buffer.alloc(16, 7);
  process.env.BLOG_ADMIN_PIN_HASH = salt.toString("hex") + ":" + scryptSync(dummyPin, salt, 64).toString("hex");
  assert.equal(validPin(dummyPin), true);
  assert.equal(validPin("000000"), false);
  assert.equal(validPin("not a PIN"), false);
});

test("the signed session is UID-bound, tamper resistant, and expires", () => {
  process.env.BLOG_ADMIN_SESSION_SECRET = "testing-only-not-a-production-secret-12345";
  const now = 1_700_000_000_000;
  const { value, age } = startAdminSession("owner", now);
  assert.equal(validAdminSession(value, "owner", now), true);
  assert.equal(validAdminSession(value, "other", now), false);
  assert.equal(validAdminSession(value + ".extra", "owner", now), false);
  const [p, s] = value.split(".");
  assert.equal(validAdminSession(p + "." + (s[0] === "a" ? "b" : "a") + s.slice(1), "owner", now), false);
  assert.equal(validAdminSession(value, "owner", now + age * 1000), false);
});
