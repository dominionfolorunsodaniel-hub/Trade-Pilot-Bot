import type { Candle, RiskSettings } from "./types";
import { backtest, type Trade } from "./backtest";
import { STRATEGY_META, validateSettings } from "./registry";

export type Candidate = {
  slug: string; trades: number; winRate: number | null; avgR: number | null; totalR: number; maxDrawdownR: number; profitFactor: number | null;
  trainAvgR: number | null; testAvgR: number | null; testTrades: number; tStat: number | null; eligible: boolean; reason: string; score: number;
};

export const MIN_TRADES = 15, MIN_TEST_TRADES = 5, MIN_AVG_R = 0.15, MIN_PROFIT_FACTOR = 1.2;
/** Ten strategies are compared, so luck is likely unless the result is clearly significant (t-statistic of the mean R). */
export const MIN_T_STAT = 2.5;

function tStat(t: Trade[]): number | null {
  if (t.length < 3) return null;
  const m = t.reduce((a, x) => a + x.r, 0) / t.length;
  const sd = Math.sqrt(t.reduce((a, x) => a + (x.r - m) ** 2, 0) / (t.length - 1));
  return sd > 0 ? Math.round((m / (sd / Math.sqrt(t.length))) * 100) / 100 : null;
}

const avg = (t: Trade[]) => (t.length ? Math.round((t.reduce((a, x) => a + x.r, 0) / t.length) * 100) / 100 : null);

/**
 * "Best strategy" = the one with the best historical, risk-adjusted result that ALSO stays profitable on the
 * most recent 30% of the data it was not ranked on. This reduces (it cannot remove) curve-fitting.
 * It is evidence about the past, never a prediction. Returns chosen = null if nothing qualifies.
 */
export function rankStrategies(candles: Candle[], slugs: string[], risk: RiskSettings): { chosen: string | null; ranking: Candidate[] } {
  const splitIdx = Math.floor(candles.length * 0.7);
  const splitT = candles[splitIdx]?.t ?? 0;
  const ranking: Candidate[] = [];
  for (const slug of slugs) {
    if (!STRATEGY_META[slug]) continue;
    const bt = backtest(slug, candles, validateSettings(slug, {}), risk, 200, true);
    const all = bt.allTrades ?? [];
    const train = all.filter((t) => t.openedAt < splitT), test = all.filter((t) => t.openedAt >= splitT);
    const trainAvg = avg(train), testAvg = avg(test), ts = tStat(all);
    let reason = "";
    if (bt.trades < MIN_TRADES) reason = `only ${bt.trades} trades (need ${MIN_TRADES})`;
    else if (test.length < MIN_TEST_TRADES) reason = `only ${test.length} trades in the recent test period (need ${MIN_TEST_TRADES})`;
    else if ((bt.avgR ?? 0) < MIN_AVG_R) reason = `average result ${bt.avgR}R is below ${MIN_AVG_R}R`;
    else if ((bt.profitFactor ?? 0) < MIN_PROFIT_FACTOR) reason = `profit factor ${bt.profitFactor ?? "n/a"} is below ${MIN_PROFIT_FACTOR}`;
    else if ((ts ?? 0) < MIN_T_STAT) reason = `not statistically convincing (t=${ts ?? "n/a"}, need ${MIN_T_STAT}): could be luck`;
    else if ((testAvg ?? 0) <= 0) reason = "not profitable on the recent out-of-sample period";
    else if ((trainAvg ?? 0) <= 0) reason = "not profitable on the earlier period";
    const eligible = reason === "";
    const score = eligible ? Math.min(trainAvg!, testAvg!) * Math.sqrt(bt.trades) : 0;
    ranking.push({ slug, trades: bt.trades, winRate: bt.winRate, avgR: bt.avgR, totalR: bt.totalR, maxDrawdownR: bt.maxDrawdownR, profitFactor: bt.profitFactor, trainAvgR: trainAvg, testAvgR: testAvg, testTrades: test.length, tStat: ts, eligible, reason: eligible ? "passed all checks" : reason, score: Math.round(score * 100) / 100 });
  }
  ranking.sort((a, b) => b.score - a.score || (b.avgR ?? -9) - (a.avgR ?? -9));
  const best = ranking.find((r) => r.eligible);
  return { chosen: best?.slug ?? null, ranking };
}
