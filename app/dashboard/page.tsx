import Link from "next/link";
import { DashShell } from "../../components/DashShell";
import { pageUser, when } from "../../lib/pageAuth";
import { getEntitlement } from "../../lib/entitlements";
import { query } from "../../lib/db";
import { workerHealth } from "../../lib/queue";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

export default async function Overview() {
  const user = await pageUser();
  const [ent, bots, setups, notices, worker] = await Promise.all([
    getEntitlement(user.id),
    query<{ id: string; name: string; status: string; status_reason: string | null; last_scan_at: string | null; strategy_slug: string }>("SELECT id, name, status, status_reason, last_scan_at, strategy_slug FROM bot_profiles WHERE user_id=$1 ORDER BY created_at DESC", [user.id]),
    query<{ id: string; symbol: string; timeframe: string; strategy_slug: string; result: any; created_at: string }>("SELECT id, symbol, timeframe, strategy_slug, result, created_at FROM analyses WHERE user_id=$1 AND outcome='setup' ORDER BY created_at DESC LIMIT 5", [user.id]),
    query<{ id: string; title: string; body: string; severity: string }>("SELECT id::text, title, body, severity FROM announcements WHERE active ORDER BY created_at DESC LIMIT 3"),
    workerHealth(90).catch(() => null)
  ]);
  const running = bots.filter((b) => b.status === "running").length;
  return (
    <DashShell user={user} active="/dashboard" title="Overview">
      {notices.map((n) => <div key={n.id} className={`banner ${n.severity === "info" ? "info" : n.severity === "incident" ? "incident" : ""}`}><strong>{n.title}</strong> — {n.body}</div>)}
      {running > 0 && worker && !worker.ok && <div className="banner">The analysis worker has not reported recently, so scheduled scans may be delayed. See <Link href="/status"><u>system status</u></Link>.</div>}
      <div className="panel" style={{ marginBottom: 16 }}><h2>Getting started</h2>
        {([["Do the lessons", "/dashboard/learn", false], ["Create your first bot", "/dashboard/bots/new", bots.length > 0], ["Start it", "/dashboard/bots", running > 0], ["Practise a setup on paper", "/dashboard/paper", false], ["Secure your account with 2FA", "/dashboard/settings", false]] as [string, string, boolean][]).map(([t, h, done], i) => <p key={h}>{done ? "✅" : `${i + 1}.`} <Link href={h}><u>{t}</u></Link></p>)}</div>
      <div className="grid3">
        <div className="panel"><div className="muted small">Subscription</div><h2 style={{ margin: "8px 0" }}>{ent.planName ?? "No active plan"}</h2>
          {ent.planName ? <p className="muted small">{ent.status === "past_due" ? "Payment problem: update your card. " : ""}{ent.cancelAtPeriodEnd ? "Ends" : "Renews/ends"} {when(ent.periodEnd)}</p> : <p className="muted small">Choose a plan to create and run bots.</p>}
          <Link className="ghost-button" href={ent.planName ? "/dashboard/billing" : "/pricing"}>{ent.planName ? "Manage billing" : "See plans"}</Link></div>
        <div className="panel"><div className="muted small">Bots</div><h2 style={{ margin: "8px 0" }}>{running} running / {bots.length} total</h2><p className="muted small">Plan allows {ent.limits?.max_bots ?? 0}.</p><Link className="ghost-button" href="/dashboard/bots/new">Create a bot</Link></div>
        <div className="panel"><div className="muted small">Analysis engine</div><h2 style={{ margin: "8px 0" }}>{worker ? (worker.ok ? "Worker online" : "Worker offline") : "Unknown"}</h2><p className="muted small">Bots are scanned by a background worker. Results appear in Activity.</p><Link className="ghost-button" href="/dashboard/analyze">Analyse an instrument now</Link></div>
      </div>
      <h2 className="mt">Latest setups</h2>
      {setups.length === 0 ? <div className="panel"><p className="muted">No setups yet. That is normal: setups only appear when a strategy's rules are all met. Start a bot or run a manual analysis.</p></div> :
        <div className="table-wrap"><table><thead><tr><th>When</th><th>Instrument</th><th>Strategy</th><th>Direction</th><th>Score</th></tr></thead><tbody>
          {setups.map((s) => <tr key={s.id}><td>{when(s.created_at)}</td><td>{s.symbol} {s.timeframe}</td><td>{s.strategy_slug}</td><td>{s.result.setup?.direction}</td><td>{s.result.setup?.score}</td></tr>)}</tbody></table></div>}
      <p className="muted small mt">Setups are rules-based observations, not advice or guarantees.</p>
    </DashShell>
  );
}
