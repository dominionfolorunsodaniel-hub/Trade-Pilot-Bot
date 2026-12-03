/** 3-timeframe market check: trend (EMA20/50), RSI and MACD on closed candles. A score is agreement, NOT a win probability. */
import type { Candle } from "./strategies/types";
import { ema, rsi } from "./strategies/indicators";

export type Read = { timeframe: string; trend: "up" | "down" | "mixed"; rsi: number; macd: "up" | "down" };

export function readTimeframe(timeframe: string, candles: Candle[]): Read {
  const c = candles.map((x) => x.c), last = <T,>(a: T[]) => a[a.length - 1];
  const e20 = ema(c, 20), e50 = ema(c, 50), fast = ema(c, 12), slow = ema(c, 26);
  const line = c.map((_, i) => fast[i] - slow[i]).filter(Number.isFinite);
  const signal = ema(line, 9);
  const price = last(c);
  const trend = price > last(e20) && last(e20) > last(e50) ? "up" : price < last(e20) && last(e20) < last(e50) ? "down" : "mixed";
  return { timeframe, trend, rsi: Math.round(last(rsi(c, 14)) * 10) / 10, macd: last(line) > last(signal) ? "up" : "down" };
}

/** reads must be ordered short → long timeframe; longer timeframes weigh more. */
export function verdict(reads: Read[]) {
  const weights = [20, 30, 50];
  let net = 0;
  reads.forEach((r, i) => {
    const t = r.trend === "up" ? 1 : r.trend === "down" ? -1 : 0, m = r.macd === "up" ? 1 : -1;
    const s = r.rsi > 55 && r.rsi < 70 ? 1 : r.rsi < 45 && r.rsi > 30 ? -1 : 0;
    net += (weights[i] ?? 0) * (0.6 * t + 0.25 * m + 0.15 * s);
  });
  const score = Math.round(Math.abs(net));
  const direction = score < 60 ? "wait" : net > 0 ? "up" : "down";
  const advice = direction === "wait"
    ? "Suggested option: WAIT. The timeframes do not agree strongly enough."
    : `Suggested option: only study ${direction === "up" ? "BUY" : "SELL"} setups here, and practise it on paper first. Do not chase price.`;
  return { score, direction, advice };
}
