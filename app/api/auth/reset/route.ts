import { route } from "../../../../lib/http";
import { resetPassword } from "../../../../lib/accounts";
import { HttpError } from "../../../../lib/auth";
import { password, str } from "../../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "reset", max: 10, seconds: 900 } }, async ({ body }) => {
  const pw = password(body.password);
  if (!(await resetPassword(str(body.token, "Token", 10, 200), pw))) throw new HttpError(400, "This reset link is invalid or has expired.");
  return { message: "Password updated. Please sign in." };
});
