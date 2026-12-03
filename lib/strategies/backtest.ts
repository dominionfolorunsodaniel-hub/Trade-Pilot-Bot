import type { Candle, RiskSettings, Settings } from "./types";
import { runStrategy } from "./engine";
import { STRATEGY_META } from "./registry";

export type Trade = { openedAt: number; closedAt: number; direction: "long" | "short"; entry: number; stop: number; target: number; r: number; exit: "target" | "stop" | "timeout" };

export type BacktestResult = {
  candles: number; from: number; to: number; signals: number; unfilled: number; trades: number;
  wins: number; losses: number; winRate: number | null; avgR: number | null; totalR: number; maxDrawdownR: number;
  profitFactor: number | null; tradeList: Trade[]; caveats: string[]; allTrades?: Trade[];
};

/**
 * Walk-forward backtest: at each candle the strategy only sees candles up to that point.
 * Zone setups use a limit order at the zone midpoint (expires after 10 candles); reference
 * setups enter at the next candle open. If stop and target are hit in the same candle the
 * stop is assumed first; a target is never credited on the candle where a limit order fills. No spread, commission or slippage is modelled.
 */
export function backtest(slug: string, candles: Candle[], settings: Settings, risk: RiskSettings, maxTrades = 200, keepAll = false): BacktestResult {
  const warm = STRATEGY_META[slug]?.minCandles ?? 120;
  const trades: Trade[] = [];
  let signals = 0, unfilled = 0, i = warm;
  while (i < candles.length - 1) {
    const res = runStrategy(slug, candles.slice(0, i + 1), settings, risk);
    if (res.outcome !== "setup") { i++; continue; }
    signals++;
    const s = res.setup, long = s.direction === "long";
    const limit = (s.entryLow + s.entryHigh) / 2;
    let fillIdx = -1, entry = limit;
    if (s.zoneType === "reference") { fillIdx = i + 1; entry = candles[i + 1].o; }
    else {
      for (let k = i + 1; k < Math.min(i + 11, candles.length); k++) {
        if (candles[k].l <= limit && candles[k].h >= limit) { fillIdx = k; break; }
      }
    }
    if (fillIdx < 0) { unfilled++; i++; continue; }
    const dist = Math.abs(entry - s.stop);
    if (dist <= 0) { i++; continue; }
    const target = long ? entry + risk.rewardRisk * dist : entry - risk.rewardRisk * dist;
    let exit: Trade["exit"] = "timeout", r = 0, closeIdx = Math.min(fillIdx + 50, candles.length - 1);
    let done = false;
    for (let k = fillIdx; k <= Math.min(fillIdx + 50, candles.length - 1); k++) {
      const c = candles[k];
      const hitStop = long ? c.l <= s.stop : c.h >= s.stop;
      // On the candle where a LIMIT order fills we cannot know whether the high came before or after the fill,
      // so a target hit on that candle is not credited (avoids look-ahead bias). Stops stay conservative.
      const hitTarget = k === fillIdx && s.zoneType === "zone" ? false : long ? c.h >= target : c.l <= target;
      if (hitStop) { exit = "stop"; r = -1; closeIdx = k; done = true; break; }
      if (hitTarget) { exit = "target"; r = risk.rewardRisk; closeIdx = k; done = true; break; }
    }
    if (!done) { const cl = candles[closeIdx].c; r = ((long ? cl - entry : entry - cl) / dist); }
    trades.push({ openedAt: candles[fillIdx].t, closedAt: candles[closeIdx].t, direction: s.direction, entry, stop: s.stop, target, r: Math.round(r * 100) / 100, exit });
    i = closeIdx + 1;
    if (trades.length >= maxTrades) break;
  }
  const wins = trades.filter((t) => t.r > 0).length, losses = trades.filter((t) => t.r <= 0).length;
  const totalR = trades.reduce((a, t) => a + t.r, 0);
  let peak = 0, run = 0, dd = 0;
  for (const t of trades) { run += t.r; peak = Math.max(peak, run); dd = Math.max(dd, peak - run); }
  const grossWin = trades.filter((t) => t.r > 0).reduce((a, t) => a + t.r, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.r < 0).reduce((a, t) => a + t.r, 0));
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    candles: candles.length, from: candles[0]?.t ?? 0, to: candles[candles.length - 1]?.t ?? 0,
    signals, unfilled, trades: trades.length, wins, losses,
    winRate: trades.length ? round((100 * wins) / trades.length) : null,
    avgR: trades.length ? round(totalR / trades.length) : null,
    totalR: round(totalR), maxDrawdownR: round(dd),
    profitFactor: grossLoss > 0 ? round(grossWin / grossLoss) : null,
    tradeList: trades.slice(-50),
    ...(keepAll ? { allTrades: trades } : {}),
    caveats: [
      "Historical results do not predict future results.",
      "No spread, commission, swap or slippage is included, so real results would be lower.",
      "Small samples are unreliable: fewer than ~30 trades says very little."
    ]
  };
}
