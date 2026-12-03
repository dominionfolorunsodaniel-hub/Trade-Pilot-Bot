import { route } from "../../../../lib/http";
import { queryOne } from "../../../../lib/db";
import { subscriptionManageLink } from "../../../../lib/paystack";
import { HttpError } from "../../../../lib/auth";

export const runtime = "nodejs";

/** Link where the customer can update their card (hosted by Paystack). */
export const POST = route({ auth: "user" }, async ({ user }) => {
  const s = await queryOne<{ paystack_subscription_code: string | null }>("SELECT paystack_subscription_code FROM subscriptions WHERE user_id = $1", [user!.id]);
  if (!s?.paystack_subscription_code) throw new HttpError(404, "No card-billed subscription found");
  return { url: (await subscriptionManageLink(s.paystack_subscription_code)).link };
});
