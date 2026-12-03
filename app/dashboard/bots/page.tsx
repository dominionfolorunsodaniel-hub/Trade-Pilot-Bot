import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { ActionButton } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "My bots" };

type Bot = { auto_map: Record<string, { strategy: string | null; evaluatedAt: string; ranking: { slug: string; trades: number; avgR: number | null; winRate: number | null; testAvgR: number | null; eligible: boolean; reason: string }[] }>; id: string; name: string; provider: string; instruments: string[]; timeframes: string[]; strategy_slug: string; status: string; status_reason: string | null; scan_minutes: number; last_scan_at: string | null; setups: string };

export default async function Bots() {
  const user = await pageUser();
  const bots = await query<Bot>(
    `SELECT b.auto_map, b.id, b.name, b.provider, b.instruments, b.timeframes, b.strategy_slug, b.status, b.status_reason, b.scan_minutes, b.last_scan_at,
            (SELECT COUNT(*) FROM analyses a WHERE a.bot_id=b.id AND a.outcome='setup')::text AS setups
       FROM bot_profiles b WHERE b.user_id=$1 ORDER BY b.created_at DESC`, [user.id]);
  return (
    <DashShell user={user} active="/dashboard/bots" title="My bots">
      <div className="row" style={{ marginTop: 0, marginBottom: 16 }}><Link className="primary-button" href="/dashboard/bots/new">Create a bot</Link></div>
      {bots.length === 0 && <div className="panel"><p>You have no bots yet. A bot watches the instruments you choose and records a setup whenever its strategy's rules are met.</p></div>}
      <div className="bot-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))" }}>
        {bots.map((b) => (
          <article key={b.id} className="bot-card" style={{ minHeight: 0 }}>
            <div className="bot-card-top"><span className={`badge ${b.status === "running" ? "ok" : b.status === "paused" ? "warn" : ""}`}>{b.status}</span></div>
            <h3 style={{ paddingRight: 70 }}>{b.name}</h3>
            <p>{b.strategy_slug === "auto" ? "auto-select" : b.strategy_slug} · {b.instruments.join(", ")} · {b.timeframes.join(", ")}</p>
            <p className="small">Scans every {b.scan_minutes} min · last scan {when(b.last_scan_at)} · {b.setups} setup(s) found</p>
            {b.status_reason && <p className="msg err">{b.status_reason}</p>}
            {b.strategy_slug === "auto" && (
              <details><summary>Why these strategies? (auto-select evidence)</summary>
                {Object.keys(b.auto_map).length === 0 && <p className="small muted">Evaluated on the first scan after you start the bot.</p>}
                {Object.entries(b.auto_map).map(([pair, e]) => (
                  <div key={pair} className="small"><p><b>{pair.replace("|", " · ")}</b>: {e.strategy ?? "no strategy qualified (bot stays silent)"} <span className="muted">(checked {when(e.evaluatedAt)})</span></p>
                    <div className="table-wrap"><table><thead><tr><th>Strategy</th><th>Trades</th><th>Avg R</th><th>Recent avg R</th><th>Result</th></tr></thead><tbody>
                      {e.ranking.map((r) => <tr key={r.slug}><td>{r.slug}</td><td>{r.trades}</td><td>{r.avgR ?? "–"}</td><td>{r.testAvgR ?? "–"}</td><td>{r.eligible ? "✓ qualified" : r.reason}</td></tr>)}</tbody></table></div></div>
                ))}
                <p className="small muted">Historical backtests on real candles, without spread or slippage. They show what worked in the past, not what will work next. Re-checked weekly.</p>
              </details>
            )}
            <div className="inline-forms">
              {b.status !== "running" ? <ActionButton endpoint={`/api/bots/${b.id}`} body={{ action: "start" }} label="Start" /> : <ActionButton endpoint={`/api/bots/${b.id}`} body={{ action: "pause" }} label="Pause" />}
              {b.status !== "stopped" && <ActionButton endpoint={`/api/bots/${b.id}`} body={{ action: "stop" }} label="Stop" />}
              <ActionButton endpoint={`/api/bots/${b.id}`} method="DELETE" label="Delete" danger confirm={`Delete “${b.name}” and its history?`} />
            </div>
          </article>
        ))}
      </div>
    </DashShell>
  );
}
