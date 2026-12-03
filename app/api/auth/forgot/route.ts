import { route } from "../../../../lib/http";
import { requestPasswordReset } from "../../../../lib/accounts";
import { email } from "../../../../lib/validate";
import { rateLimit } from "../../../../lib/ratelimit";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "forgot", max: 8, seconds: 3600 } }, async ({ body }) => {
  const e = email(body.email);
  if (await rateLimit(`forgot-email:${e}`, 3, 3600)) await requestPasswordReset(e);
  return { message: "If an account exists for that email, a reset link has been sent." };
});
