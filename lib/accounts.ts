import { timingSafeEqual } from "node:crypto";
import { query, queryOne } from "./db";
import { hashPassword, newToken, sha256, verifyPassword } from "./auth";
import { sendTransactionalEmail } from "./email";
import { appUrl, env } from "./config";
import { ValidationError } from "./validate";

export type Mailer = (to: string, subject: string, text: string) => Promise<void>;

export const defaultMailer: Mailer = async (to, subject, text) => {
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM")) throw new Error("Email service is not configured");
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  await sendTransactionalEmail({ to, subject, text, html: `<p style="font-family:sans-serif;white-space:pre-line">${esc}</p>` });
};

async function issueToken(userId: string, kind: "verify" | "reset", hours: number): Promise<string> {
  const token = newToken();
  await query("DELETE FROM email_tokens WHERE user_id = $1 AND kind = $2 AND used_at IS NULL RETURNING id", [userId, kind]);
  await query("INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1,$2,$3, NOW() + ($4 * INTERVAL '1 hour')) RETURNING id", [userId, kind, sha256(token), hours]);
  return token;
}

export async function registerUser(email: string, password: string, displayName: string, mail: Mailer = defaultMailer): Promise<{ id: string; emailSent: boolean }> {
  const existing = await queryOne("SELECT id FROM app_users WHERE lower(email) = lower($1)", [email]);
  if (existing) throw new ValidationError("An account with this email already exists");
  const row = await queryOne<{ id: string }>(
    "INSERT INTO app_users (email, password_hash, display_name) VALUES ($1,$2,$3) RETURNING id",
    [email, await hashPassword(password), displayName]
  );
  const id = row!.id;
  let emailSent = true;
  try { await sendVerification(id, email, mail); } catch { emailSent = false; }
  return { id, emailSent };
}

export async function sendVerification(userId: string, email: string, mail: Mailer = defaultMailer): Promise<void> {
  const token = await issueToken(userId, "verify", 48);
  await mail(email, "Verify your Trade Pilot Bot email", `Welcome to Trade Pilot Bot.\n\nConfirm your email address: ${appUrl()}/verify?token=${token}\n\nThis link expires in 48 hours. If you did not sign up, ignore this email.`);
}

/** Consumes a verify/reset token exactly once. */
async function consume(token: string, kind: "verify" | "reset"): Promise<string | null> {
  const row = await queryOne<{ user_id: string }>(
    `UPDATE email_tokens SET used_at = NOW() WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > NOW() RETURNING user_id`,
    [sha256(token), kind]
  );
  return row?.user_id ?? null;
}

export async function verifyEmail(token: string): Promise<boolean> {
  const uid = await consume(token, "verify");
  if (!uid) return false;
  await query("UPDATE app_users SET email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE id = $1 RETURNING id", [uid]);
  return true;
}

/** Always behaves the same whether or not the email exists (no account enumeration). */
export async function requestPasswordReset(email: string, mail: Mailer = defaultMailer): Promise<void> {
  const u = await queryOne<{ id: string }>("SELECT id FROM app_users WHERE lower(email) = lower($1) AND NOT disabled", [email]);
  if (!u) return;
  const token = await issueToken(u.id, "reset", 1);
  try { await mail(email, "Reset your Trade Pilot Bot password", `Reset your password: ${appUrl()}/reset?token=${token}\n\nThe link works once and expires in 1 hour. If you did not ask for this, ignore this email.`); } catch { /* do not leak */ }
}

export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
  const uid = await consume(token, "reset");
  if (!uid) return false;
  await query("UPDATE app_users SET password_hash = $2, updated_at = NOW() WHERE id = $1 RETURNING id", [uid, await hashPassword(newPassword)]);
  await query("DELETE FROM sessions WHERE user_id = $1 RETURNING id", [uid]); // sign out everywhere
  return true;
}

// A dummy hash so unknown emails cost the same time as wrong passwords.
let dummy: Promise<string> | null = null;

export async function checkLogin(email: string, password: string): Promise<{ id: string; disabled: boolean } | null> {
  const u = await queryOne<{ id: string; password_hash: string; disabled: boolean }>("SELECT id, password_hash, disabled FROM app_users WHERE lower(email) = lower($1)", [email]);
  if (!u) {
    dummy ??= hashPassword("not-a-real-password-0");
    await verifyPassword(password, await dummy);
    return null;
  }
  const ok = await verifyPassword(password, u.password_hash);
  return ok ? { id: u.id, disabled: u.disabled } : null;
}

/** Authenticate the deployment-configured first admin. The password is hashed
 * before it is stored and is never returned to the browser. */
export async function authenticateEnvAdmin(email: string, password: string): Promise<{ id: string; disabled: boolean } | null> {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (!configuredEmail || !configuredPassword || email !== configuredEmail) return null;
  if (configuredPassword.length < 16) throw new Error("ADMIN_PASSWORD must be at least 16 characters");

  const supplied = Buffer.from(password, "utf8");
  const expected = Buffer.from(configuredPassword, "utf8");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;

  const displayName = (process.env.ADMIN_NAME?.trim() || "Administrator").slice(0, 60);
  const existing = await queryOne<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM app_users WHERE lower(email)=lower($1)", [configuredEmail]
  );

  if (existing) {
    const passwordUnchanged = await verifyPassword(configuredPassword, existing.password_hash);
    const nextHash = passwordUnchanged ? existing.password_hash : await hashPassword(configuredPassword);
    const row = await queryOne<{ id: string; disabled: boolean }>(
      `UPDATE app_users SET password_hash=$2, display_name=$3, role='admin',
         email_verified_at=COALESCE(email_verified_at,NOW()), disabled=FALSE, updated_at=NOW()
       WHERE id=$1 RETURNING id, disabled`,
      [existing.id, nextHash, displayName]
    );
    if (!passwordUnchanged) await query("DELETE FROM sessions WHERE user_id=$1 RETURNING id", [existing.id]);
    return row ? { id: row.id, disabled: row.disabled } : null;
  }

  const row = await queryOne<{ id: string; disabled: boolean }>(
    `INSERT INTO app_users (email, password_hash, display_name, role, email_verified_at, disabled)
     VALUES ($1,$2,$3,'admin',NOW(),FALSE)
     ON CONFLICT (lower(email)) DO UPDATE SET
       password_hash=EXCLUDED.password_hash, role='admin',
       email_verified_at=COALESCE(app_users.email_verified_at,NOW()),
       disabled=FALSE, updated_at=NOW()
     RETURNING id, disabled`,
    [configuredEmail, await hashPassword(configuredPassword), displayName]
  );
  return row ? { id: row.id, disabled: row.disabled } : null;
}
