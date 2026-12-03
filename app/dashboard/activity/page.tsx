import { DashShell } from "../../../components/DashShell";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity" };

type Row = { id: string; symbol: string; timeframe: string; strategy_slug: string; outcome: string; result: any; created_at: string; bot_name: string | null };
const n = (x: number) => (Math.abs(x) >= 1000 ? x.toFixed(2) : Math.abs(x) >= 10 ? x.toFixed(3) : x.toFixed(5));

export default async function Activity({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await pageUser();
  const { show } = await searchParams;
  const onlySetups = show !== "all";
  const rows = await query<Row>(
    `SELECT a.id::text, a.symbol, a.timeframe, a.strategy_slug, a.outcome, a.result, a.created_at, b.name AS bot_name
       FROM analyses a LEFT JOIN bot_profiles b ON b.id = a.bot_id WHERE a.user_id=$1 ${onlySetups ? "AND a.outcome='setup'" : ""} ORDER BY a.created_at DESC LIMIT 100`, [user.id]);
  return (
    <DashShell user={user} active="/dashboard/activity" title="Bot activity">
      <div className="tabs"><a className={`tab ${onlySetups ? "on" : ""}`} href="/dashboard/activity">Setups only</a><a className={`tab ${!onlySetups ? "on" : ""}`} href="/dashboard/activity?show=all">Every scan (incl. “no setup” and data problems)</a></div>
      {rows.length === 0 && <div className="panel"><p className="muted">Nothing here yet. Start a bot and wait for its first scan, or run a manual analysis.</p></div>}
      <div className="stack">
        {rows.map((r) => (
          <div className="panel" key={r.id}>
            <div className="row" style={{ margin: 0, justifyContent: "space-between" }}>
              <strong>{r.symbol} · {r.timeframe} · {r.strategy_slug}</strong>
              <span className={`badge ${r.outcome === "setup" ? "ok" : r.outcome === "no_setup" ? "" : "warn"}`}>{r.outcome.replace("_", " ")}</span>
            </div>
            <p className="muted small">{r.bot_name ?? "Manual"} · {when(r.created_at)}</p>
            {r.outcome === "setup" && r.result.setup ? <>
              <p><b>{r.result.setup.direction === "long" ? "Long" : "Short"}</b> · score {r.result.setup.score}/100 · {r.result.setup.zoneType === "zone" ? `entry zone ${n(r.result.setup.entryLow)}–${n(r.result.setup.entryHigh)}` : `reference ${n(r.result.setup.entryLow)}`} · stop {n(r.result.setup.stop)} · targets {r.result.setup.targets.map(n).join(" / ")}</p>
              <details><summary>Why this setup</summary><ul>{r.result.setup.reasons.map((x: string) => <li key={x}>{x}</li>)}</ul><p className="small">{r.result.setup.invalidation}</p>{r.result.explanation && <p className="pre">{r.result.explanation}</p>}</details>
            </> : <p className="small">{(r.result.notes ?? []).join(" ")}</p>}
          </div>
        ))}
      </div>
    </DashShell>
  );
}
