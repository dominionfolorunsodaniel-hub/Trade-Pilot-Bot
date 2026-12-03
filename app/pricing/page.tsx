import Link from "next/link";
import { PublicShell } from "../../components/PublicShell";
import { query } from "../../lib/db";
import { currentUser } from "../../lib/http";
import { getEntitlement } from "../../lib/entitlements";
import { naira } from "../../lib/pageAuth";
import { ActionButton } from "../../components/Form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pricing" };

type Plan = { code: string; name: string; rank: number; price_kobo: string; limits: Record<string, any>; features: string[] };
type Strat = { name: string; min_rank: number };

export default async function Pricing() {
  const [plans, strats, user] = await Promise.all([
    query<Plan>("SELECT code, name, rank, price_kobo::text, limits, features FROM plans WHERE active ORDER BY rank"),
    query<Strat>("SELECT s.name, p.rank AS min_rank FROM strategies s JOIN plans p ON p.code=s.min_plan_code WHERE s.enabled ORDER BY s.sort_order"),
    currentUser().catch(() => null)
  ]);
  const ent = user ? await getEntitlement(user.id) : null;
  return (
    <PublicShell>
      <div className="pub-wrap">
        <h1>Plans</h1>
        <p className="lead">Monthly plans in Nigerian naira. Higher plans unlock more strategies, instruments, timeframes, bots and backtests. Cancel any time; access continues until the end of the period you paid for. No plan guarantees profit.</p>
        <div className="price-grid mt">
          {plans.map((p) => (
            <div key={p.code} className={`price-card ${ent?.planCode === p.code ? "cur" : ""}`}>
              <h3>{p.name}</h3>
              <div className="price">{naira(p.price_kobo)}<small> / month</small></div>
              <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <small className="muted">{p.limits.max_bots} bot(s) · {p.limits.max_instruments_per_bot} instruments/bot · {p.limits.max_backtests_per_day} backtests/day · scans every {p.limits.min_scan_minutes}+ min</small>
              {ent?.planCode === p.code ? <span className="badge ok">Your current plan</span>
                : user ? <ActionButton endpoint="/api/billing/checkout" body={{ plan: p.code }} label={`Choose ${p.name}`} />
                : <Link className="ghost-button" href="/register">Create account to subscribe</Link>}
            </div>
          ))}
        </div>
        <h2 className="mt">Strategy availability</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Strategy</th>{plans.map((p) => <th key={p.code}>{p.name}</th>)}</tr></thead>
          <tbody>{strats.map((s) => <tr key={s.name}><td>{s.name}</td>{plans.map((p) => <td key={p.code}>{p.rank >= s.min_rank ? "✓" : "—"}</td>)}</tr>)}</tbody>
        </table></div>
        <h2 className="mt">Usage limits</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Limit</th>{plans.map((p) => <th key={p.code}>{p.name}</th>)}</tr></thead>
          <tbody>
            {([["Bot profiles", "max_bots"], ["Instruments per bot", "max_instruments_per_bot"], ["Backtests per day", "max_backtests_per_day"], ["Fastest scan (minutes)", "min_scan_minutes"]] as const).map(([l, k]) => <tr key={k}><td>{l}</td>{plans.map((p) => <td key={p.code}>{p.limits[k]}</td>)}</tr>)}
            <tr><td>Timeframes</td>{plans.map((p) => <td key={p.code}>{(p.limits.timeframes as string[]).join(", ")}</td>)}</tr>
          </tbody>
        </table></div>
        <p className="muted small mt">Payments are processed by Paystack. Subscriptions activate only after Paystack confirms the payment to our server.</p>
      </div>
    </PublicShell>
  );
}
