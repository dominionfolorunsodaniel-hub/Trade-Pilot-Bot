import { route, currentUser } from "../../../lib/http";
import { query } from "../../../lib/db";
import { email, str } from "../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ limit: { name: "support", max: 5, seconds: 3600 } }, async ({ body }) => {
  const user = await currentUser();
  const from = user ? user.email : email(body.email);
  await query("INSERT INTO support_messages (user_id, email, subject, body) VALUES ($1,$2,$3,$4) RETURNING id", [user?.id ?? null, from, str(body.subject, "Subject", 3, 120), str(body.message, "Message", 10, 3000)]);
  return { message: "Thanks. Your message was sent to support." };
});
