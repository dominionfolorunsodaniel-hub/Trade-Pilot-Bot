import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { CandleChart, type Level } from "../../../components/CandleChart";
import { Account } from "../../../components/Account";
import { Explain } from "../../../components/Explain";
import { newsFor } from "../../../lib/news";
import { quality } from "../../../lib/quality";
import { AutoRefresh } from "../../../components/AutoRefresh";
import { pageUser, when } from "../../../lib/pageAuth";
import { query, queryOne } from "../../../lib/db";
import { fetchCandles, type MarketData } from "../../../lib/market";
import { rateLimit } from "../../../lib/ratelimit";
import type { Setup } from "../../../lib/strategies/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live chart" };

type Bot = { connection_id: string | null; id: string; name: string; provider: string; instruments: string[]; timeframes: string[]; status: string; strategy_slug: string };

export default async function Live({ searchParams }: { searchParams: Promise<{ bot?: string; s?: string; tf?: string }> }) {
  const user = await pageUser();
  const q = await searchParams;
  const bots = await query<Bot>("SELECT id::text, connection_id::text, name, provider, instruments, timeframes, status, strategy_slug FROM bot_profiles WHERE user_id=$1 ORDER BY created_at DESC", [user.id]);
  const bot = bots.find((b) => b.id === q.bot) ?? bots[0];
  if (!bot) return <DashShell user={user} active="/dashboard/live" title="Live chart"><div className="panel"><p>Create a bot first to see its chart.</p><Link className="primary-button" href="/dashboard/bots/new">Create a bot</Link></div></DashShell>;
  const symbol = bot.instruments.find((x) => x === q.s) ?? bot.instruments[0];
  const tf = bot.timeframes.find((x) => x === q.tf) ?? bot.timeframes[0];
  const link = (b: string, s: string, t: string) => `/dashboard/live?${new URLSearchParams({ bot: b, s, tf: t })}`;

  let data: MarketData | null = null, error = "";
  try {
    if (!(await rateLimit(`chart:${user.id}`, 20, 60))) throw new Error("Chart refreshed too often. It will try again shortly.");
    const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider=$1 AND symbol=$2", [bot.provider, symbol]);
    if (!inst) throw new Error("Instrument not found");
    data = await fetchCandles(bot.provider, inst.provider_symbol, tf, 100);
  } catch (e) { error = e instanceof Error ? e.message : "Could not load the chart"; }

  const a = await queryOne<{ id: string; outcome: string; result: { setup?: Setup; notes?: string[]; explanation?: string }; created_at: string }>(
    "SELECT id::text, outcome, result, created_at FROM analyses WHERE user_id=$1 AND bot_id=$2 AND symbol=$3 AND timeframe=$4 ORDER BY created_at DESC LIMIT 1", [user.id, bot.id, symbol, tf]);
  const orders = await query<{ id: string; status: string; entry_price: string | null; stop_price: string | null; target_price: string | null }>(
    "SELECT id::text, status, entry_price::text, stop_price::text, target_price::text FROM orders WHERE user_id=$1 AND bot_id=$2 AND symbol=$3 AND status='open' LIMIT 3", [user.id, bot.id, symbol]);
  const setup = a?.outcome === "setup" ? a.result.setup : undefined;
  const levels: Level[] = setup ? [
    { label: "Entry hi", price: setup.entryHigh, color: "#e8c878" }, { label: "Entry lo", price: setup.entryLow, color: "#e8c878" },
    { label: "Stop", price: setup.stop, color: "#ff6d7d" }, ...setup.targets.map((p, i) => ({ label: `Target ${i + 1}`, price: p, color: "#45d6a0" }))] : [];
  for (const o of orders) if (o.entry_price) levels.push({ label: `My buy #${o.id}`, price: Number(o.entry_price), color: "#a18bff" });

  const chips = (items: { key: string; label: string; href: string; on: boolean }[]) => <p>{items.map((i) => <Link key={i.key} className={i.on ? "primary-button" : "ghost-button"} style={{ margin: "0 6px 6px 0", display: "inline-block" }} href={i.href}>{i.label}</Link>)}</p>;
  return (
    <DashShell user={user} active="/dashboard/live" title="Live chart">
      <AutoRefresh seconds={60} />
      {chips(bots.map((b) => ({ key: b.id, label: b.name, href: link(b.id, b.instruments[0], b.timeframes[0]), on: b.id === bot.id })))}
      {chips(bot.instruments.map((s) => ({ key: s, label: s, href: link(bot.id, s, tf), on: s === symbol })))}
      {chips(bot.timeframes.map((t) => ({ key: t, label: t, href: link(bot.id, symbol, t), on: t === tf })))}
      <div className="panel">
        {data ? <><CandleChart candles={data.candles.slice(-80)} levels={levels} />
          <p className="muted small">Last closed candle opened {when(new Date(data.lastClosedAt!))}. Refreshes about every minute; it is not tick-by-tick.</p>
          {data.stale && <div className="banner">This data is old (market closed or feed delayed).</div>}</> : <p className="msg err">{error}</p>}
      </div>
      <div className="banner mt">{(await newsFor(symbol)).text}</div>
      <div className="panel mt"><h2>What the bot sees</h2>
        <p className="muted small">Bot “{bot.name}” is {bot.status}. Strategy: {bot.strategy_slug}. {a ? `Last scan ${when(a.created_at)}.` : "No scan yet for this market."}</p>
        {setup && <><p><strong>{setup.direction === "long" ? "Possible BUY (long) setup" : "Possible SELL (short) setup"}</strong>, score {setup.score}/100. This describes the scan time above; price may have moved since.</p>
          <ul>{setup.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          <p><strong>Protection filter:</strong> {quality(setup).label}</p>
          <p><strong>What cancels it:</strong> {setup.invalidation}</p>
          {a?.result.explanation && <p>{a.result.explanation}</p>}</>}
        {a && !setup && <><p>No valid setup. The bot waits until every rule is met.</p><ul>{a.result.notes?.map((n, i) => <li key={i}>{n}</li>)}</ul></>}
      </div>
      {a && <div className="panel mt"><Explain key={a.id} analysisId={Number(a.id)} /></div>}
      <Account userId={user.id} connectionId={bot.connection_id} />
      <div className="panel mt"><h2>How to read the chart</h2><ul>
        <li><b>Green candle:</b> price closed higher than it opened. <b>Red:</b> it closed lower. The thin lines show the highest and lowest price.</li>
        <li><b style={{ color: "#6da8ff" }}>Blue:</b> latest closed price.</li>
        <li><b style={{ color: "#e8c878" }}>Gold:</b> entry area the rules are watching.</li>
        <li><b style={{ color: "#ff6d7d" }}>Red dashed:</b> stop, where the idea is wrong and a loss is limited. Real fills can be worse.</li>
        <li><b style={{ color: "#45d6a0" }}>Green dashed:</b> targets. Price may never reach them.</li>
        <li><b style={{ color: "#a18bff" }}>Purple:</b> your open orders placed through this bot, if any. Other trades in your broker app are not shown.</li>
      </ul><p className="muted small">Analysis only, not financial advice. No profit is guaranteed.</p></div>
    </DashShell>
  );
}
