import { randomUUID } from "node:crypto";
import { route } from "../../../../lib/http";
import { query, queryOne } from "../../../../lib/db";
import { initializeTransaction } from "../../../../lib/paystack";
import { env, appUrl } from "../../../../lib/config";
import { HttpError } from "../../../../lib/auth";
import { str } from "../../../../lib/validate";
import { audit } from "../../../../lib/audit";

export const runtime = "nodejs";

/** Starts a Paystack checkout. This NEVER activates a plan; only the verified webhook does. */
export const POST = route({ auth: "user", verified: true, limit: { name: "checkout", max: 10, seconds: 3600 } }, async ({ user, body, ip }) => {
  if (!env("PAYSTACK_SECRET_KEY")) throw new HttpError(503, "Payments are not configured yet.");
  const plan = await queryOne<{ code: string; price_kobo: string; paystack_plan_code: string | null; active: boolean }>(
    "SELECT code, price_kobo::text, paystack_plan_code, active FROM plans WHERE code = $1", [str(body.plan, "Plan", 2, 30)]);
  if (!plan || !plan.active) throw new HttpError(404, "Plan not found");
  if (!plan.paystack_plan_code) throw new HttpError(503, "This plan is not connected to the payment provider yet.");
  const reference = `tp_${randomUUID().replace(/-/g, "")}`;
  const tx = await initializeTransaction({
    email: user!.email, amountKobo: Number(plan.price_kobo), planCode: plan.paystack_plan_code, reference,
    callbackUrl: `${appUrl()}/dashboard/billing?ref=${reference}`, metadata: { user_id: user!.id, plan_code: plan.code }
  });
  await query("INSERT INTO payments (user_id, reference, plan_code, amount_kobo, currency, status) VALUES ($1,$2,$3,$4,'NGN','pending') RETURNING id", [user!.id, reference, plan.code, plan.price_kobo]);
  await audit(user!.id, "checkout.started", "plan", plan.code, { reference }, ip);
  return { url: tx.authorization_url };
});
