import { cookies } from "next/headers";
import { route } from "../../../../lib/http";
import { query, queryOne } from "../../../../lib/db";
import { verifyPassword, hashPassword, sha256, SESSION_COOKIE, HttpError } from "../../../../lib/auth";
import { audit } from "../../../../lib/audit";
import { oneOf, str, password } from "../../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ auth: "user", limit: { name: "account", max: 20, seconds: 900 } }, async ({ user, body, ip }) => {
  const action = oneOf(body.action, ["name", "password", "signout-others", "alerts"] as const, "Action");
  const current = sha256((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  const signOutOthers = () => query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2 RETURNING id", [user!.id, current]);
  let message = "Saved.";
  if (action === "name") {
    await query("UPDATE app_users SET display_name = $2, updated_at = NOW() WHERE id = $1 RETURNING id", [user!.id, str(body.name, "Name", 1, 60)]);
  } else if (action === "password") {
    if (user!.email.toLowerCase() === process.env.ADMIN_EMAIL?.trim().toLowerCase()) throw new HttpError(400, "Change the admin password in Vercel (ADMIN_PASSWORD), then redeploy.");
    const u = await queryOne<{ password_hash: string }>("SELECT password_hash FROM app_users WHERE id = $1", [user!.id]);
    if (!(await verifyPassword(typeof body.current === "string" ? body.current : "", u!.password_hash))) throw new HttpError(400, "Current password is wrong");
    await query("UPDATE app_users SET password_hash = $2, updated_at = NOW() WHERE id = $1 RETURNING id", [user!.id, await hashPassword(password(body.next))]);
    await signOutOthers();
    message = "Password changed. Other devices were signed out.";
  } else if (action === "signout-others") {
    await signOutOthers();
    message = "Other devices were signed out.";
  } else {
    await query("UPDATE bot_profiles SET notify_email = $2, updated_at = NOW() WHERE user_id = $1 RETURNING id", [user!.id, body.email === true]);
  }
  await audit(user!.id, `account.${action}`, "user", user!.id, {}, ip);
  return { message };
});
