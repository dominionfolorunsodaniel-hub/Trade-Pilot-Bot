import { DashShell } from "../../../components/DashShell";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { rateLimit } from "../../../lib/ratelimit";
import { syncSignals } from "../../../lib/signals";
import { summarise } from "../../../lib/paper";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Signal history" };

export default async function History() {
  const user = await pageUser();
  if (await rateLimit(`signals:${user.id}`, 1, 60)) await syncSignals(user.id);
  const rows = await query<{ id: string; symbol: string; timeframe: string; result: any; created_at: string; status: string | null; r: number | null }>(
    "SELECT a.id::text, a.symbol, a.timeframe, a.result, a.created_at, s.status, s.r FROM analyses a LEFT JOIN signal_results s ON s.analysis_id=a.id WHERE a.user_id=$1 AND a.outcome='setup' ORDER BY a.created_at DESC LIMIT 100", [user.id]);
  const closed = await query<{ r: number }>("SELECT r FROM signal_results WHERE user_id=$1 AND status IN ('win','loss') ORDER BY updated_at", [user.id]);
  const s = summarise(closed.map((x) => Number(x.r)), 0.1);
  return (
    <DashShell user={user} active="/dashboard/history" title="Signal history">
      <div className="panel"><p>Judged signals: <b>{s.trades}</b> · Wins {s.wins} · Losses {s.losses} · Total {s.totalR} R after estimated costs</p><p className="muted small">Every setup is listed, including losses. Results are estimates from candles, not real fills.</p></div>
      <div className="table-wrap mt"><table><thead><tr><th>When</th><th>Market</th><th>Side</th><th>Score</th><th>Result</th></tr></thead><tbody>
        {rows.map((a) => <tr key={a.id}><td>{when(a.created_at)}</td><td>{a.symbol} {a.timeframe}</td><td>{a.result.setup?.direction}</td><td>{a.result.setup?.score}</td><td>{a.status ?? "pending"}{a.r !== null ? ` (${Number(a.r).toFixed(2)} R)` : ""}</td></tr>)}
      </tbody></table></div>
    </DashShell>
  );
}
