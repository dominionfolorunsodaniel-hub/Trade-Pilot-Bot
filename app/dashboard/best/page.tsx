import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { ActionButton } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { newsFor } from "../../../lib/news";
import { quality } from "../../../lib/quality";
import { lossStatus } from "../../../lib/limits";
import type { Setup } from "../../../lib/strategies/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Best option" };

export default async function Best() {
  const user = await pageUser();
  const loss = await lossStatus(user.id);
  const rows = await query<{ id: string; symbol: string; timeframe: string; result: { setup?: Setup }; created_at: string }>(
    "SELECT id::text, symbol, timeframe, result, created_at FROM analyses WHERE user_id=$1 AND outcome='setup' AND bot_id IS NOT NULL AND created_at > NOW() - INTERVAL '2 hours' ORDER BY created_at DESC LIMIT 20", [user.id]);
  const ranked = rows.flatMap((a) => a.result.setup ? [{ ...a, s: a.result.setup, q: quality(a.result.setup) }] : []).filter((x) => x.q.pass).sort((a, b) => b.s.score - a.s.score || b.q.netRR - a.q.netRR);
  const top = ranked[0];
  const news = top ? await newsFor(top.symbol) : null;
  return (
    <DashShell user={user} active="/dashboard/best" title="Best option now">
      {loss.reached ? <div className="panel"><h2>🛑 Stop for today</h2><p>You reached your limit of {loss.max} losing practice trades. Review your journal and return tomorrow.</p></div>
        : news?.events.length ? <div className="panel"><h2>🟡 WAIT</h2><p>{news.text}</p></div>
        : !top ? <div className="panel"><h2>🟡 WAIT</h2><p>No setup from the last 2 hours passes the protection filter. Not trading is a valid choice.</p></div>
        : <div className="panel"><h2>{top.symbol} {top.timeframe}: {top.s.direction === "long" ? "BUY" : "SELL"} setup</h2><p>Score {top.s.score}/100 · reward to risk after costs {top.q.netRR} · found {when(top.created_at)}</p>
            <p>Entry {top.s.entryLow} – {top.s.entryHigh} · Stop {top.s.stop} · Target {top.s.targets[0]}</p><ul>{top.s.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <p>{news?.text}</p><p><b>Cancelled if:</b> {top.s.invalidation}</p><ActionButton endpoint="/api/paper" body={{ analysisId: Number(top.id) }} label="Practise this (no money)" /></div>}
      <p className="muted small mt">This ranks rule matches. It cannot guarantee profit. <Link href="/dashboard/journal"><u>Set your daily loss limit</u></Link>.</p>
    </DashShell>
  );
}
