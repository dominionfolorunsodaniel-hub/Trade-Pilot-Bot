import { DashShell } from "../../../components/DashShell";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { quality } from "../../../lib/quality";
import { newsFor } from "../../../lib/news";
import type { Setup } from "../../../lib/strategies/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Use with any trading app" };

export default async function AnyApp() {
  const user = await pageUser();
  const rows = await query<{ id: string; symbol: string; timeframe: string; result: { setup?: Setup }; created_at: string }>(
    "SELECT id::text, symbol, timeframe, result, created_at FROM analyses WHERE user_id=$1 AND outcome='setup' AND created_at > NOW() - INTERVAL '2 hours' ORDER BY created_at DESC LIMIT 5", [user.id]);
  const cards = await Promise.all(rows.map(async (r) => ({ ...r, news: await newsFor(r.symbol) })));
  return (
    <DashShell user={user} active="/dashboard/anyapp" title="Use with any trading app">
      <div className="panel"><p>Setups can be read alongside MT4, MT5, Binance, Bybit or another app. You check and type them in yourself, on a <b>demo account</b> first. This page does not connect to or control those apps.</p></div>
      {cards.length === 0 && <div className="panel mt">No setup in the last 2 hours. Waiting is fine.</div>}
      {cards.map((c) => { const s = c.result.setup; if (!s) return null; return (
        <div className="panel mt" key={c.id}><p className="muted small">{when(c.created_at)} · {quality(s).label}</p><p>{c.news.text}</p>
          <pre style={{ whiteSpace: "pre-wrap", userSelect: "all" }}>{`${c.symbol} ${c.timeframe}\n${s.direction === "long" ? "BUY" : "SELL"}\nEntry: ${s.entryLow} - ${s.entryHigh}\nStop loss: ${s.stop}\nTake profit: ${s.targets.join(" / ")}`}</pre>
          <p className="muted small">Prices differ between brokers. Check symbol name, current price and spread first.</p>
          <a className="ghost-button" target="_blank" rel="noreferrer" href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(c.symbol.replace("/", ""))}`}>Open on TradingView</a></div>); })}
    </DashShell>
  );
}
