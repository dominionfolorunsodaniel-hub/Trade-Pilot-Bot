import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { JsonForm, ActionButton } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { getEntitlement } from "../../../lib/entitlements";
import { query } from "../../../lib/db";
import { autoTradingEnabled } from "../../../lib/execution";

export const dynamic = "force-dynamic";
export const metadata = { title: "Broker connections" };

export default async function Connections() {
  const user = await pageUser();
  const ent = await getEntitlement(user.id);
  const conns = await query<{ id: string; label: string; environment: string; key_hint: string; verified_at: string }>("SELECT id, label, environment, key_hint, verified_at FROM broker_connections WHERE user_id=$1 ORDER BY created_at DESC", [user.id]);
  const orders = await query<{ id: string; symbol: string; status: string; quote_spent: string | null; entry_price: string | null; stop_price: string | null; target_price: string | null; note: string | null; created_at: string }>("SELECT id::text, symbol, status, quote_spent::text, entry_price::text, stop_price::text, target_price::text, note, created_at FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20", [user.id]);
  const allowed = !!ent.limits?.auto_trade;
  return (
    <DashShell user={user} active="/dashboard/connections" title="Broker connections">
      <div className="banner info"><strong>Your money stays in your Binance account.</strong> The bot connects with an API key that can only read your balance and place Spot orders. We reject any key that has withdrawals or transfers enabled, and we re-check this before every trade. Never share your Binance password.</div>
      {!autoTradingEnabled() && <div className="banner">Automatic execution is currently switched off by the platform owner. You can still connect an account and receive alerts.</div>}
      {!allowed ? <div className="panel"><p>Broker connections and auto-execution are included from the Pilot plan upward.</p><Link className="primary-button" href="/pricing">See plans</Link></div> : <div className="grid2">
        <div className="panel"><h2>Connect Binance</h2>
          <ol className="small" style={{ lineHeight: 1.9, paddingLeft: 18 }}>
            <li>On Binance: Profile → API Management → Create API → “System generated”.</li>
            <li>Tick <b>Enable Reading</b> and <b>Enable Spot &amp; Margin Trading</b> only.</li>
            <li>Leave <b>Enable Withdrawals</b> and transfers <b>OFF</b>. (Binance requires IP restriction for withdrawals, so a key without it cannot withdraw.)</li>
            <li>Paste the key and secret here. Start with “testnet” keys from testnet.binance.vision to try it with fake money.</li>
          </ol>
          <JsonForm endpoint="/api/connections" submit="Verify and connect" resetOnSuccess fields={[
            { name: "label", label: "Label", placeholder: "My Binance" }, { name: "environment", label: "Account type", type: "select", options: [{ value: "live", label: "Live (real money)" }, { value: "testnet", label: "Testnet (practice, fake money)" }] },
            { name: "apiKey", label: "API key", type: "password" }, { name: "apiSecret", label: "API secret", type: "password", help: "Stored encrypted. It cannot be viewed again by you, by us, or by an admin." }]} /></div>
        <div className="panel"><h2>Connected accounts</h2>
          {conns.length === 0 ? <p className="muted">None yet.</p> : conns.map((c) => <div className="status-row" key={c.id}><span>{c.label} <span className="badge">{c.environment}</span><br /><small className="muted">key …{c.key_hint} · checked {when(c.verified_at)}</small></span><ActionButton endpoint={`/api/connections/${c.id}`} method="DELETE" label="Remove" danger confirm="Remove this connection? Bots using it go back to alerts-only." /></div>)}</div>
      </div>}
      <h2 className="mt">Trades placed by your bots</h2>
      {orders.length === 0 ? <div className="panel"><p className="muted">No trades yet.</p></div> : <div className="table-wrap"><table><thead><tr><th>When</th><th>Pair</th><th>Status</th><th>Spent</th><th>Entry</th><th>Stop</th><th>Target</th><th>Note</th></tr></thead><tbody>{orders.map((o) => <tr key={o.id}><td>{when(o.created_at)}</td><td>{o.symbol}</td><td><span className={`badge ${o.status === "open" ? "ok" : o.status === "failed" ? "bad" : ""}`}>{o.status}</span></td><td>{o.quote_spent ? Number(o.quote_spent).toFixed(2) : "—"}</td><td>{o.entry_price ? Number(o.entry_price).toFixed(4) : "—"}</td><td>{o.stop_price ?? "—"}</td><td>{o.target_price ?? "—"}</td><td className="small">{o.note}</td></tr>)}</tbody></table></div>}
    </DashShell>
  );
}
