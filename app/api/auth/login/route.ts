import { route } from "../../../../lib/http";
import { email } from "../../../../lib/validate";
import { authenticateEnvAdmin, checkLogin } from "../../../../lib/accounts";
import { createSession, SESSION_COOKIE, cookieOptions, HttpError } from "../../../../lib/auth";
import { rateLimit } from "../../../../lib/ratelimit";
import { twoFactorEnabled, checkSecondFactor } from "../../../../lib/twofactor";
import { audit } from "../../../../lib/audit";
import { cookies } from "next/headers";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "login-ip", max: 30, seconds: 900 } }, async ({ body, ip, req }) => {
  const e = email(body.email);
  if (!(await rateLimit(`login-email:${e}`, 8, 900))) throw new HttpError(429, "Too many attempts for this account. Try again in 15 minutes.");
  const pw = typeof body.password === "string" ? body.password : "";
  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const u = configuredAdminEmail && e === configuredAdminEmail
    ? await authenticateEnvAdmin(e, pw)
    : await checkLogin(e, pw);
  if (!u || u.disabled) {
    await audit(null, "login.failed", "user", e, {}, ip);
    throw new HttpError(401, "Incorrect email or password");
  }
  if (await twoFactorEnabled(u.id)) {
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!code) throw new HttpError(401, "Enter your 6-digit authenticator code (or a backup code)");
    if (!(await checkSecondFactor(u.id, code))) {
      await audit(null, "login.2fa_failed", "user", u.id, {}, ip);
      throw new HttpError(401, "That code is wrong or already used. Wait for a new one.");
    }
  }
  const s = await createSession(u.id, req.headers.get("user-agent"));
  (await cookies()).set(SESSION_COOKIE, s.token, cookieOptions(s.expires));
  await audit(u.id, "login.ok", "user", u.id, {}, ip);
  return {};
});
