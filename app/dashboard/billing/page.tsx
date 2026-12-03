import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { ActionButton } from "../../../components/Form";
import { pageUser, naira, when } from "../../../lib/pageAuth";
import { getEntitlement } from "../../../lib/entitlements";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Billing" };

export default async function Billing({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const user = await pageUser();
  const { ref } = await searchParams;
  const [ent, pays, plans, sub] = await Promise.all([
    getEntitlement(user.id),
    query<{ reference: string; plan_code: string; amount_kobo: string; status: string; paid_at: string | null; created_at: string }>("SELECT reference, plan_code, amount_kobo::text, status, paid_at, created_at FROM payments WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20", [user.id]),
    query<{ code: string; name: string; price_kobo: string; rank: number }>("SELECT code, name, price_kobo::text, rank FROM plans WHERE active ORDER BY rank"),
    query<{ paystack_subscription_code: string | null }>("SELECT paystack_subscription_code FROM subscriptions WHERE user_id=$1", [user.id])
  ]);
  const cardBilled = ent.source === "paystack" && !!sub[0]?.paystack_subscription_code;
  return (
    <DashShell user={user} active="/dashboard/billing" title="Billing & subscription">
      {ref && <div className="banner info">Thanks. We are waiting for the payment provider to confirm your payment. Your plan activates only after that confirmation reaches our server (usually within a minute). Refresh this page to check.</div>}
      <div className="panel">
        <div className="muted small">Current status</div>
        <h2 style={{ margin: "6px 0" }}>{ent.planName ?? "No active subscription"} {ent.status !== "none" && <span className={`badge ${ent.status === "active" ? "ok" : "warn"}`}>{ent.status.replace("_", " ")}</span>}</h2>
        {ent.source === "admin_role" && <p className="muted">You are an administrator: every plan limit and feature is unlocked for your account.</p>}
        {ent.periodEnd && ent.source !== "admin_role" && <p className="muted">{ent.cancelAtPeriodEnd ? "Access ends" : "Current period ends"} {when(ent.periodEnd)}{ent.source === "admin_grant" ? " (granted by an administrator)" : ""}.</p>}
        {ent.status === "past_due" && <p className="msg err">The last renewal payment failed. Update your card to keep access after the period ends.</p>}
        <div className="row">
          {cardBilled && <ActionButton endpoint="/api/billing/manage" label="Update card" />}
          {ent.planName && ent.source !== "admin_role" && !ent.cancelAtPeriodEnd && <ActionButton endpoint="/api/billing/cancel" label="Cancel subscription" danger confirm="Cancel? You keep access until the end of the period you paid for." />}
        </div>
        <p className="muted small">How to cancel: press “Cancel subscription” above. It stops future charges immediately; your plan remains active until the date shown. You can also cancel from the Paystack link in your payment emails, or contact support.</p>
      </div>
      <h2 className="mt">{ent.planName ? "Change plan" : "Choose a plan"}</h2>
      <div className="inline-forms">{plans.map((p) => ent.planCode === p.code ? <span key={p.code} className="badge ok">{p.name} (current)</span> : <ActionButton key={p.code} endpoint="/api/billing/checkout" body={{ plan: p.code }} label={`${p.name} · ${naira(p.price_kobo)}/mo`} />)}</div>
      <p className="muted small">Plan changes apply after the payment is confirmed. If you are switching plans, cancel the old subscription first to avoid double billing. See <Link href="/pricing"><u>full comparison</u></Link>.</p>
      <h2 className="mt">Billing history</h2>
      {pays.length === 0 ? <div className="panel"><p className="muted">No payments yet.</p></div> :
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Plan</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead><tbody>
          {pays.map((p) => <tr key={p.reference}><td>{when(p.paid_at ?? p.created_at)}</td><td>{p.plan_code}</td><td>{naira(p.amount_kobo)}</td><td><span className={`badge ${p.status === "success" ? "ok" : p.status === "failed" ? "bad" : "warn"}`}>{p.status}</span></td><td className="small">{p.reference}</td></tr>)}</tbody></table></div>}
    </DashShell>
  );
}
