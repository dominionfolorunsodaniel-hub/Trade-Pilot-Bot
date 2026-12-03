import { DashShell } from "../../../components/DashShell";
import { ActionButton } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { syncPaper } from "../../../lib/paperSync";
import { rateLimit } from "../../../lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Paper trading" };

export default async function Paper() {
  const user = await pageUser();
  if (await rateLimit(`papersync:${user.id}`, 1, 60)) await syncPaper(user.id);
  const [fresh, trades] = await Promise.all([
    query<{ id: string; symbol: string; timeframe: string; result: any; created_at: string }>("SELECT id::text, symbol, timeframe, result, created_at FROM analyses a WHERE user_id=$1 AND outcome='setup' AND bot_id IS NOT NULL AND created_at > NOW() - INTERVAL '2 hours' AND NOT EXISTS (SELECT 1 FROM paper_trades p WHERE p.analysis_id=a.id AND p.user_id=$1) ORDER BY created_at DESC LIMIT 10", [user.id]),
    query<{ id: string; symbol: string; timeframe: string; direction: string; entry: number; stop: number; target: number; status: string; r: number | null; created_at: string }>("SELECT id::text, symbol, timeframe, direction, entry, stop, target, status, r, created_at FROM paper_trades WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50", [user.id])
  ]);
  return (
    <DashShell user={user} active="/dashboard/paper" title="Paper trading">
      <h2>New setups you can practise</h2>
      {fresh.length === 0 && <div className="panel"><p className="muted">None in the last 2 hours. Keep a bot running.</p></div>}
      {fresh.map((f) => <div className="panel mt" key={f.id}><p><strong>{f.symbol} {f.timeframe}</strong> · {f.result.setup?.direction} · score {f.result.setup?.score}/100 · {when(f.created_at)}</p><ActionButton endpoint="/api/paper" body={{ analysisId: Number(f.id) }} label="Practise this (no money)" /></div>)}
      <h2 className="mt">My practice trades</h2>
      <div className="table-wrap"><table><thead><tr><th>Saved</th><th>Market</th><th>Side</th><th>Entry</th><th>Stop</th><th>Target</th><th>Status</th><th>Result (R)</th></tr></thead><tbody>
        {trades.map((t) => <tr key={t.id}><td>{when(t.created_at)}</td><td>{t.symbol} {t.timeframe}</td><td>{t.direction}</td><td>{t.entry.toPrecision(6)}</td><td>{t.stop.toPrecision(6)}</td><td>{t.target.toPrecision(6)}</td><td>{t.status}</td><td>{t.r === null ? "—" : t.r.toFixed(2)}</td></tr>)}
      </tbody></table></div>
    </DashShell>
  );
}
