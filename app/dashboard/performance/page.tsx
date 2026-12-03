import { DashShell } from "../../../components/DashShell";
import { pageUser } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { summarise } from "../../../lib/paper";

export const dynamic = "force-dynamic";
export const metadata = { title: "Performance" };

export default async function Performance() {
  const user = await pageUser();
  const rows = await query<{ r: number }>("SELECT r FROM paper_trades WHERE user_id=$1 AND status IN ('win','loss') ORDER BY closed_at", [user.id]);
  const s = summarise(rows.map((x) => Number(x.r)), 0.1);
  const card = (k: string, v: string) => <div className="panel" key={k}><div className="muted small">{k}</div><h2>{v}</h2></div>;
  return (
    <DashShell user={user} active="/dashboard/performance" title="Performance (paper trades)">
      <div className="grid3">{card("Closed trades", String(s.trades))}{card("Wins / losses", `${s.wins} / ${s.losses}`)}{card("Win rate", s.winRate === null ? "—" : `${s.winRate}%`)}{card("Total result", `${s.totalR} R`)}{card("Worst drop", `${s.maxDrawdownR} R`)}</div>
      <div className="panel mt"><p><strong>{s.enough ? (s.totalR > 0 ? "Positive so far on paper. Keep testing; this is not proof of future profit." : "Losing on paper. Suggested option: do not use real money; change or stop this approach.") : `Not enough data yet (${s.trades}/30). Suggested option: keep practising.`}</strong></p>
        <p className="muted small">1 R = the amount risked on one trade. An estimated cost of 0.1 R per trade is subtracted. Real spreads and fees may be higher.</p></div>
    </DashShell>
  );
}
