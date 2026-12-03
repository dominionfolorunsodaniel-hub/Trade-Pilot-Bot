import { route } from "../../../../lib/http";
import { email, password, str } from "../../../../lib/validate";
import { registerUser } from "../../../../lib/accounts";
import { createSession, SESSION_COOKIE, cookieOptions } from "../../../../lib/auth";
import { audit } from "../../../../lib/audit";
import { cookies } from "next/headers";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "register", max: 10, seconds: 3600 } }, async ({ body, ip, req }) => {
  const e = email(body.email), p = password(body.password), n = str(body.name ?? "", "Name", 0, 60);
  const { id, emailSent } = await registerUser(e, p, n);
  await audit(id, "user.registered", "user", id, {}, ip);
  const s = await createSession(id, req.headers.get("user-agent"));
  (await cookies()).set(SESSION_COOKIE, s.token, cookieOptions(s.expires));
  return { emailSent, message: emailSent ? "Account created. Check your email to verify your address." : "Account created, but the verification email could not be sent yet. Contact support." };
});
