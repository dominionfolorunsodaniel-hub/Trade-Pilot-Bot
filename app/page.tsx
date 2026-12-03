import Link from "next/link";
import { PublicShell } from "../components/PublicShell";

export const dynamic = "force-dynamic";

const features = [
  ["Real market candles", "Analysis runs on candles from a documented market-data provider. If data is missing or stale, the tool says so instead of guessing."],
  ["Ten rules-based strategies", "Trend following, breakout & retest, EMA confluence, RSI, liquidity sweeps, Fair Value Gaps, order blocks, BOS/CHoCH, supply & demand and SMC/ICT confluence."],
  ["“No valid setup” is a valid answer", "Setups appear only when every rule is met. Each one shows its entry zone (when the strategy has one), stop, targets and a transparent score breakdown."],
  ["Backtest before you trust", "Walk-forward backtests on real history, with honest caveats: no spread or slippage, and small samples flagged."],
  ["Your bot, your rules", "A setup wizard for instruments, timeframes, strategy-specific settings and risk filters. Plan limits are enforced on the server."],
  ["No broker passwords, no withdrawals", "The bot reads market data and reports analysis. It never asks for your broker login and never touches your funds."]
];

export default async function Home() {
  return (
    <PublicShell>
      <div className="pub-wrap">
        <div className="eyebrow">MARKET ANALYSIS FOR FOREX · METALS · CRYPTO</div>
        <h1>Systematic chart analysis you can inspect.</h1>
        <p className="lead">Trade Pilot Bot scans the instruments you choose, applies strategy rules to real market data, and reports setups with their reasoning, or tells you there is none. It is an analysis tool, not a profit promise.</p>
        <div className="row"><Link className="primary-button" href="/register">Create your account</Link><Link className="ghost-button" href="/pricing">See plans</Link></div>
        <div className="feature-grid">{features.map(([t, d]) => <div className="feature" key={t}><h3>{t}</h3><p>{d}</p></div>)}</div>
        <div className="banner">Trading leveraged products such as forex, CFDs and crypto carries a high risk of loss. Past or simulated performance does not predict future results. Read the <Link href="/legal/risk"><u>risk disclosure</u></Link> before subscribing.</div>
      </div>
    </PublicShell>
  );
}
