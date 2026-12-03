import { query, queryOne } from "./db";
import { sha256 } from "./auth";
import { verifyTransaction, type VerifiedTransaction } from "./paystack";
import { audit } from "./audit";

type PaystackEvent = { event: string; data: Record<string, any> };
type Verify = (reference: string) => Promise<VerifiedTransaction>;

function metaOf(m: VerifiedTransaction["metadata"]): Record<string, unknown> {
  if (!m) return {};
  if (typeof m === "string") { try { return JSON.parse(m); } catch { return {}; } }
  return m;
}

/**
 * Idempotent webhook processing. Plans are only ever activated here, after:
 *  1. the HMAC signature was verified by the route, and
 *  2. the transaction was re-verified directly with Paystack's API (status, amount, currency).
 * The browser's "payment success" redirect never unlocks anything.
 */
export async function handlePaystackEvent(rawBody: string, verify: Verify = verifyTransaction): Promise<{ handled: boolean; detail: string }> {
  const evt = JSON.parse(rawBody) as PaystackEvent;
  const hash = sha256(rawBody);
  const fresh = await query("INSERT INTO webhook_events (event_hash, provider, event_type) VALUES ($1,'paystack',$2) ON CONFLICT DO NOTHING RETURNING event_hash", [hash, String(evt.event).slice(0, 60)]);
  if (fresh.length === 0) return { handled: false, detail: "duplicate event ignored" };
  try {
    return await dispatch(evt, verify);
  } catch (e) {
    // allow Paystack's retry to be processed again
    await query("DELETE FROM webhook_events WHERE event_hash = $1 RETURNING event_hash", [hash]);
    throw e;
  }
}

async function findUserByEmail(email?: string) {
  if (!email) return null;
  return queryOne<{ id: string }>("SELECT id FROM app_users WHERE lower(email) = lower($1)", [email]);
}

async function dispatch(evt: PaystackEvent, verify: Verify): Promise<{ handled: boolean; detail: string }> {
  const d = evt.data ?? {};
  switch (evt.event) {
    case "charge.success": {
      const ref = String(d.reference ?? "");
      if (!ref) return { handled: false, detail: "no reference" };
      const tx = await verify(ref); // server-to-server confirmation
      if (tx.status !== "success") return { handled: false, detail: `transaction status ${tx.status}` };
      const meta = metaOf(tx.metadata);
      let userId = typeof meta.user_id === "string" ? meta.user_id : null;
      if (userId) {
        const u = await queryOne<{ id: string }>("SELECT id FROM app_users WHERE id = $1::uuid", [userId]);
        userId = u?.id ?? null;
      }
      if (!userId) userId = (await findUserByEmail(tx.customer?.email))?.id ?? null;
      if (!userId) return { handled: false, detail: "no matching user" };
      let plan = typeof meta.plan_code === "string"
        ? await queryOne<{ code: string; price_kobo: string }>("SELECT code, price_kobo::text FROM plans WHERE code = $1", [meta.plan_code]) : null;
      const psPlan = tx.plan?.plan_code ?? d.plan?.plan_code;
      if (!plan && psPlan) plan = await queryOne<{ code: string; price_kobo: string }>("SELECT code, price_kobo::text FROM plans WHERE paystack_plan_code = $1", [psPlan]);
      if (!plan) return { handled: false, detail: "no matching plan" };
      if (tx.currency !== "NGN" || Number(tx.amount) < Number(plan.price_kobo)) {
        await audit(null, "payment.amount_mismatch", "payment", ref, { expected: plan.price_kobo, got: tx.amount, currency: tx.currency });
        return { handled: false, detail: "amount/currency mismatch: plan NOT activated" };
      }
      await query(
        `INSERT INTO payments (user_id, reference, plan_code, amount_kobo, currency, status, paid_at)
         VALUES ($1,$2,$3,$4,$5,'success',COALESCE($6::timestamptz, NOW()))
         ON CONFLICT (reference) DO UPDATE SET status = 'success', paid_at = COALESCE(payments.paid_at, EXCLUDED.paid_at) RETURNING id`,
        [userId, ref, plan.code, tx.amount, tx.currency, tx.paid_at ?? null]
      );
      await query(
        `INSERT INTO subscriptions (user_id, plan_code, status, source, current_period_end)
         VALUES ($1,$2,'active','paystack', NOW() + INTERVAL '31 days')
         ON CONFLICT (user_id) DO UPDATE SET plan_code = EXCLUDED.plan_code, status = 'active', source = 'paystack', cancel_at_period_end = FALSE,
           current_period_end = GREATEST(subscriptions.current_period_end, NOW()) + INTERVAL '31 days', updated_at = NOW()
         RETURNING id`,
        [userId, plan.code]
      );
      await audit(userId, "subscription.activated", "plan", plan.code, { reference: ref });
      return { handled: true, detail: `plan ${plan.code} active` };
    }
    case "subscription.create": {
      const user = await findUserByEmail(d.customer?.email);
      if (!user || !d.subscription_code) return { handled: false, detail: "no matching user" };
      await query(
        `UPDATE subscriptions SET paystack_subscription_code = $2, paystack_email_token = $3, updated_at = NOW() WHERE user_id = $1 RETURNING id`,
        [user.id, d.subscription_code, d.email_token ?? null]
      );
      return { handled: true, detail: "subscription codes stored" };
    }
    case "invoice.payment_failed": {
      const code = d.subscription?.subscription_code ?? d.subscription_code;
      if (!code) return { handled: false, detail: "no subscription code" };
      await query("UPDATE subscriptions SET status = 'past_due', updated_at = NOW() WHERE paystack_subscription_code = $1 AND status = 'active' RETURNING id", [code]);
      return { handled: true, detail: "marked past_due" };
    }
    case "subscription.disable":
    case "subscription.not_renew": {
      const code = d.subscription_code ?? d.subscription?.subscription_code;
      if (!code) return { handled: false, detail: "no subscription code" };
      // access continues until the paid period ends; the entitlement query enforces the end date
      await query("UPDATE subscriptions SET status = 'cancelled', cancel_at_period_end = TRUE, updated_at = NOW() WHERE paystack_subscription_code = $1 RETURNING id", [code]);
      return { handled: true, detail: "cancelled at period end" };
    }
    default:
      return { handled: false, detail: `event ${evt.event} not used` };
  }
}
