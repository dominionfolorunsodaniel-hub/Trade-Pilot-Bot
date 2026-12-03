import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { pageUser } from "../../../lib/pageAuth";
import { getEntitlement } from "../../../lib/entitlements";
import { query } from "../../../lib/db";
import { fetchCandles } from "../../../lib/market";
import { rateLimit } from "../../../lib/ratelimit";
import { readTimeframe, verdict, type Read } from "../../../lib/mtf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Market check" };

export default async function Check({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const user = await pageUser();
  const ent = await getEntitlement(user.id);
  const { s } = await searchParams;
  const list = ent.limits ? await query<{ symbol: string; provider: string; provider_symbol: string }>("SELECT i.symbol, i.provider, i.provider_symbol FROM instruments i JOIN plans p ON p.code=i.min_plan_code WHERE i.enabled AND p.rank <= $1 ORDER BY i.symbol", [ent.rank]) : [];
  const inst = list.find((i) => `${i.provider}:${i.symbol}` === s);
  let reads: Read[] = [], error = "";
  if (inst) try {
    if (!(await rateLimit(`check:${user.id}`, 2, 60))) throw new Error("Please wait a minute before checking again.");
    for (const tf of ["5min", "15min", "1h"]) {
      const md = await fetchCandles(inst.provider, inst.provider_symbol, tf, 200);
      if (md.stale) throw new Error("The market data is old (market closed or delayed), so no suggestion is made.");
      reads.push(readTimeframe(tf, md.candles));
    }
  } catch (e) { reads = []; error = e instanceof Error ? e.message : "Could not check"; }
  const v = reads.length === 3 ? verdict(reads) : null;
  return (
    <DashShell user={user} active="/dashboard/check" title="Market check (3 timeframes)">
      {!ent.limits && <div className="panel">You need an active subscription.</div>}
      <p>{list.map((i) => <Link key={i.provider + i.symbol} className={inst === i ? "primary-button" : "ghost-button"} style={{ display: "inline-block", margin: "0 6px 6px 0" }} href={`/dashboard/check?s=${encodeURIComponent(`${i.provider}:${i.symbol}`)}`}>{i.symbol}{i.provider === "binance" ? " (Binance)" : ""}</Link>)}</p>
      {error && <p className="msg err">{error}</p>}
      {v && inst && <><div className="panel"><h2>{v.direction === "wait" ? "🟡 WAIT" : v.direction === "up" ? "🟢 Leaning UP" : "🔴 Leaning DOWN"}</h2><p>Agreement score: {v.score}/100 (not a win probability)</p><p><strong>{v.advice}</strong></p>
        <p><a href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(inst.symbol.replace("/", ""))}`} target="_blank" rel="noreferrer"><u>Open TradingView chart</u></a></p></div>
        <div className="table-wrap mt"><table><thead><tr><th>Timeframe</th><th>Trend</th><th>RSI</th><th>MACD</th></tr></thead><tbody>{reads.map((r) => <tr key={r.timeframe}><td>{r.timeframe}</td><td>{r.trend}</td><td>{r.rsi}</td><td>{r.macd}</td></tr>)}</tbody></table></div></>}
    </DashShell>
  );
}
