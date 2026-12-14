import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const SESSION_AGE = 30 * 60;

function secret(): string {
  const value = process.env.BLOG_ADMIN_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("Admin session not configured");
  return value;
}

function equal(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function validPin(value: string) {
  const [salt, hash, extra] = (process.env.BLOG_ADMIN_PIN_HASH ?? "").split(":");
  if (!/^[a-f0-9]{32}$/i.test(salt ?? "") || !/^[a-f0-9]{128}$/i.test(hash ?? "") || extra !== undefined) {
    throw new Error("PIN hash not configured");
  }
  if (!/^\d{6,10}$/.test(value)) return false;
  return equal(scryptSync(value, Buffer.from(salt, "hex"), 64), Buffer.from(hash, "hex"));
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest();
}

export function startAdminSession(uid: string, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ uid, exp: Math.floor(now / 1000) + SESSION_AGE })).toString("base64url");
  return { value: payload + "." + signature(payload).toString("base64url"), age: SESSION_AGE };
}

export function validAdminSession(value: string | undefined, uid: string, now = Date.now()) {
  if (!value) return false;
  const [payload, raw, extra] = value.split(".");
  if (!payload || !raw || extra || value.length > 1024) return false;
  try {
    if (!equal(Buffer.from(raw, "base64url"), signature(payload))) return false;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return data.uid === uid && typeof data.exp === "number" && Math.floor(now / 1000) < data.exp;
  } catch { return false; }
}
