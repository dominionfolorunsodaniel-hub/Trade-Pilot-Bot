import { route } from "../../../../lib/http";
import { query, queryOne } from "../../../../lib/db";
import { disableSubscription } from "../../../../lib/paystack";
import { HttpError } from "../../../../lib/auth";
import { audit } from "../../../../lib/audit";

export const runtime = "nodejs";

export const POST = route({ auth: "user" }, async ({ user, ip }) => {
  const s = await queryOne<{ source: string; paystack_subscription_code: string | null; paystack_email_token: string | null }>(
    "SELECT source, paystack_subscription_code, paystack_email_token FROM subscriptions WHERE user_id = $1 AND current_period_end > NOW()", [user!.id]);
  if (!s) throw new HttpError(404, "No active subscription");
  if (s.source === "paystack") {
    if (!s.paystack_subscription_code || !s.paystack_email_token) throw new HttpError(409, "Your subscription is still being set up. Try again in a few minutes or contact support.");
    await disableSubscription(s.paystack_subscription_code, s.paystack_email_token);
  }
  // access continues until the paid period ends
  await query("UPDATE subscriptions SET status = 'cancelled', cancel_at_period_end = TRUE, updated_at = NOW() WHERE user_id = $1 RETURNING id", [user!.id]);
  await audit(user!.id, "subscription.cancel_requested", "user", user!.id, {}, ip);
  return { message: "Cancelled. You keep access until the end of the period you already paid for." };
});
