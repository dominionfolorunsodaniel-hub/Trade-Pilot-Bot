import { route } from "../../../../lib/http";
import { sendVerification } from "../../../../lib/accounts";
import { HttpError } from "../../../../lib/auth";

export const runtime = "nodejs";

export const POST = route({ auth: "user", limit: { name: "resend", max: 5, seconds: 3600 } }, async ({ user }) => {
  if (user!.email_verified_at) return { message: "Your email is already verified." };
  try { await sendVerification(user!.id, user!.email); } catch { throw new HttpError(503, "Email delivery is not available right now. Contact support."); }
  return { message: "Verification email sent." };
});
