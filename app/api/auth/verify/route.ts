import { route } from "../../../../lib/http";
import { verifyEmail } from "../../../../lib/accounts";
import { HttpError } from "../../../../lib/auth";
import { str } from "../../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "verify", max: 20, seconds: 900 } }, async ({ body }) => {
  if (!(await verifyEmail(str(body.token, "Token", 10, 200)))) throw new HttpError(400, "This verification link is invalid or has expired.");
  return {};
});
