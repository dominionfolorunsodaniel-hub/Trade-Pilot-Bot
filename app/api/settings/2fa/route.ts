import { route } from "../../../../lib/http";
import { queryOne } from "../../../../lib/db";
import { verifyPassword, HttpError } from "../../../../lib/auth";
import { startSetup, enable, disable, checkSecondFactor, twoFactorEnabled } from "../../../../lib/twofactor";
import { audit } from "../../../../lib/audit";
import { oneOf } from "../../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ auth: "user", limit: { name: "2fa", max: 20, seconds: 900 } }, async ({ user, body, ip }) => {
  const action = oneOf(body.action, ["start", "enable", "disable"] as const, "Action");
  const code = typeof body.code === "string" ? body.code : "";
  if (action === "enable") {
    const codes = await enable(user!.id, code);
    if (!codes) throw new HttpError(400, "Wrong code. Check your authenticator app and try again.");
    await audit(user!.id, "2fa.enabled", "user", user!.id, {}, ip);
    return { backupCodes: codes };
  }
  const u = await queryOne<{ password_hash: string }>("SELECT password_hash FROM app_users WHERE id = $1", [user!.id]);
  if (!(await verifyPassword(typeof body.password === "string" ? body.password : "", u!.password_hash))) throw new HttpError(400, "Wrong password");
  if (action === "start") {
    if (await twoFactorEnabled(user!.id)) throw new HttpError(400, "Two-step verification is already on");
    return await startSetup(user!.id, user!.email);
  }
  if (!(await checkSecondFactor(user!.id, code))) throw new HttpError(400, "Wrong or already used code");
  await disable(user!.id);
  await audit(user!.id, "2fa.disabled", "user", user!.id, {}, ip);
  return {};
});
