import { route } from "../../../lib/http";
import { query } from "../../../lib/db";
import { intRange } from "../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ auth: "user" }, async ({ user, body }) => {
  await query("INSERT INTO user_limits (user_id, max_daily_losses) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET max_daily_losses=$2 RETURNING user_id", [user!.id, intRange(body.max, "Limit", 1, 10)]);
  return { message: "Daily limit saved." };
});
