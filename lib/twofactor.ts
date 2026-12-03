/** Two-step verification: standard TOTP (RFC 6238, SHA-1, 6 digits, 30s) plus one-time backup codes. */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { query, queryOne } from "./db";
import { sha256 } from "./auth";
import { encryptSecret, decryptSecret } from "./vault";

const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const b of buf) {
    value = ((value << 8) | b) & 0xffff; bits += 8;
    while (bits >= 5) { out += ABC[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ABC[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of s.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = ((value << 5) | ABC.indexOf(ch)) & 0xffff; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function totp(secret: Buffer, step: number, digits = 6): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}

/** Returns the matching time step (allows 30s clock drift), or null. */
export function matchStep(secretB32: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const cur = Math.floor(now / 30000), key = base32Decode(secretB32);
  for (const s of [cur, cur - 1, cur + 1]) if (timingSafeEqual(Buffer.from(totp(key, s)), Buffer.from(code))) return s;
  return null;
}

type Row = { secret_enc: string; enabled: boolean };

/** A missing table (migration 005 not run yet) means nobody can have 2FA. Every other error is thrown. */
async function row(userId: string): Promise<Row | null> {
  try { return await queryOne<Row>("SELECT secret_enc, enabled FROM user_2fa WHERE user_id = $1", [userId]); }
  catch (e) {
    if (e instanceof Error && /user_2fa.*does not exist/i.test(e.message)) return null;
    throw e;
  }
}

export async function twoFactorEnabled(userId: string): Promise<boolean> {
  return !!(await row(userId))?.enabled;
}

/** Checks an app code (each code works once) or consumes a backup code. */
export async function checkSecondFactor(userId: string, input: string): Promise<boolean> {
  const r = await row(userId);
  if (!r?.enabled) return false;
  const code = input.replace(/[\s-]/g, "").toLowerCase();
  if (/^\d{6}$/.test(code)) {
    const step = matchStep(decryptSecret(r.secret_enc), code);
    if (step === null) return false;
    const used = await query("UPDATE user_2fa SET last_step = $2 WHERE user_id = $1 AND last_step < $2 RETURNING user_id", [userId, step]);
    return used.length === 1;
  }
  if (!/^[0-9a-f]{10}$/.test(code)) return false;
  const used = await query("UPDATE user_2fa SET backup_hashes = array_remove(backup_hashes, $2) WHERE user_id = $1 AND $2 = ANY(backup_hashes) RETURNING user_id", [userId, sha256(code)]);
  return used.length === 1;
}

export async function startSetup(userId: string, email: string): Promise<{ secret: string; uri: string }> {
  const secret = base32Encode(randomBytes(20));
  const saved = await query(
    `INSERT INTO user_2fa (user_id, secret_enc) VALUES ($1,$2)
     ON CONFLICT (user_id) DO UPDATE SET secret_enc = $2, last_step = 0, updated_at = NOW() WHERE NOT user_2fa.enabled
     RETURNING user_id`, [userId, encryptSecret(secret)]);
  if (!saved.length) throw new Error("Two-step verification is already on");
  return { secret, uri: `otpauth://totp/${encodeURIComponent(`Trade Pilot Bot:${email}`)}?secret=${secret}&issuer=${encodeURIComponent("Trade Pilot Bot")}` };
}

/** Turns 2FA on after the user proves their app works. Returns backup codes (shown once). */
export async function enable(userId: string, code: string): Promise<string[] | null> {
  const r = await row(userId);
  if (!r || r.enabled) return null;
  const step = matchStep(decryptSecret(r.secret_enc), code.replace(/\s/g, ""));
  if (step === null) return null;
  const codes = Array.from({ length: 8 }, () => randomBytes(5).toString("hex"));
  // hashes are hex only, so the comma-joined parameter is safe to split
  await query("UPDATE user_2fa SET enabled = TRUE, last_step = $2, backup_hashes = string_to_array($3, ','), updated_at = NOW() WHERE user_id = $1 RETURNING user_id", [userId, step, codes.map(sha256).join(",")]);
  return codes;
}

export async function disable(userId: string): Promise<void> {
  await query("DELETE FROM user_2fa WHERE user_id = $1 RETURNING user_id", [userId]);
}
