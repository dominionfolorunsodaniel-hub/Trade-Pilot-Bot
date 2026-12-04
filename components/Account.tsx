import Link from "next/link";
import { query } from "../lib/db";
import { Binance, type Env } from "../lib/binance";
import { decryptSecret } from "../lib/vault";

/** Read-only view of the signed-in user's own connected Binance account. */
export async function Account({ userId, connectionId }: { userId: string; connectionId: string | null }) {
  const conn = await query<{ label: string; environment: Env; api_key_enc: string; api_secret_enc: string }>(
    "SELECT label, environment, api_key_enc, api_secret_enc FROM broker_connections WHERE user_id=$1 AND ($2::uuid IS NULL OR id=$2::uuid) ORDER BY created_at DESC LIMIT 1", [userId, connectionId]);
  const c = conn[0];
  if (!c) return <div className="panel mt"><h2>Your trading account</h2><p>No Binance account connected. Suggested: connect a <b>testnet</b> key with withdrawals disabled.</p><Link className="ghost-button" href="/dashboard/connections">Connect</Link></div>;
  try {
    const api = new Binance(decryptSecret(c.api_key_enc), decryptSecret(c.api_secret_enc), c.environment);
    const [acct, orders] = await Promise.all([api.account(), api.openOrders()]);
    const held = acct.balances.filter((b) => Number(b.free) + Number(b.locked) > 0).slice(0, 12);
    return (
      <div className="panel mt"><h2>Your trading account: {c.label} ({c.environment})</h2>
        <h3>Balances</h3><ul>{held.map((b) => <li key={b.asset}>{b.asset}: {Number(b.free)} free, {Number(b.locked)} in orders</li>)}</ul>
        <h3>Open orders ({orders.length})</h3>{orders.length === 0 ? <p className="muted">None.</p> : <ul>{orders.slice(0, 20).map((o) => <li key={o.orderId}>{o.symbol} {o.side} {o.type}: {Number(o.origQty)} at {Number(o.price) || Number(o.stopPrice) || "market"}</li>)}</ul>}
        <p className="muted small">Read from Binance when this page loads and about every minute. Viewing places no orders.</p></div>
    );
  } catch {
    return <div className="panel mt"><h2>Your trading account</h2><p className="msg err">Could not read the account right now. Check the connection, or Binance may block this server region.</p></div>;
  }
}
