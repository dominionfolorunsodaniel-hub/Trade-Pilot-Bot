import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { query, queryOne } from "./db";

export const SESSION_COOKIE = "tp_session";
export const SESSION_DAYS = 14;

const N = 16384, R = 8, P = 1, KEYLEN = 64;

function scrypt(password: string, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number; maxmem: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** Password hashing: scrypt with a per-user random salt. Plaintext is never stored. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, "base64");
  const key = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export type SessionUser = {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  email_verified_at: string | null;
  disabled: boolean;
};

/** Creates a DB-backed session; only the SHA-256 of the token is stored. */
export async function createSession(userId: string, userAgent: string | null): Promise<{ token: string; expires: Date }> {
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await query("INSERT INTO sessions (user_id, token_hash, expires_at, user_agent) VALUES ($1,$2,$3,$4)", [
    userId, sha256(token), expires.toISOString(), userAgent?.slice(0, 200) ?? null
  ]);
  return { token, expires };
}

export async function userFromToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const u = await queryOne<SessionUser>(
    `SELECT u.id, u.email, u.display_name, u.role, u.email_verified_at, u.disabled
       FROM sessions s JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [sha256(token)]
  );
  if (!u || u.disabled) return null;
  return u;
}

export async function destroySession(token: string): Promise<void> {
  await query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
}

export function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires
  };
}

/** Throws a typed error that route helpers convert into a 401/403 response. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function requireUser(u: SessionUser | null): SessionUser {
  if (!u) throw new HttpError(401, "Please sign in");
  return u;
}

export function requireAdmin(u: SessionUser | null): SessionUser {
  const user = requireUser(u);
  if (user.role !== "admin") throw new HttpError(403, "Not allowed");
  return user;
}

/**
 * CSRF defence for cookie-authenticated mutations: the Origin (or Referer) host
 * must match the request host. Combined with SameSite=Lax cookies.
 */
export function sameOriginOk(origin: string | null, referer: string | null, host: string | null): boolean {
  const src = origin ?? referer;
  if (!src || !host) return false;
  try {
    return new URL(src).host === host;
  } catch {
    return false;
  }
}
