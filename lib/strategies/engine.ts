import type { Candle, Direction, Factor, RiskSettings, Setup, Settings, StrategyResult } from "./types";
import { atr, ema, rsi } from "./indicators";
import { findFVGs, findOrderBlocks, findStructure, findSupplyDemand, findSweeps, touchesZone, fmt, type Finding } from "./detectors";
import { STRATEGY_META } from "./registry";

type Ctx = {
  c: Candle[]; n: number; atrNow: number; last: Candle;
  e20: number[]; e50: number[]; e200: number[]; hasVolume: boolean; avgVol: number;
  settings: Settings; risk: RiskSettings;
};

const noSetup = (...notes: string[]): StrategyResult => ({ outcome: "no_setup", notes });
const f = (name: string, max: number, met: boolean): Factor => ({ name, max, met, points: met ? max : 0 });

function trendSide(x: Ctx): Direction | null {
  const a = x.e50[x.n - 1], b = x.e200[x.n - 1];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return a > b && x.last.c > b ? "long" : a < b && x.last.c < b ? "short" : null;
}

function build(x: Ctx, strategy: string, dir: Direction, zoneType: "zone" | "reference", lo: number, hi: number,
  invalidation: number, factors: Factor[], reasons: string[], invalidationText: string): StrategyResult | null {
  const usable = factors.filter((q) => q.max > 0);
  const max = usable.reduce((s, q) => s + q.max, 0);
  const score = max === 0 ? 0 : Math.round((100 * usable.reduce((s, q) => s + q.points, 0)) / max);
  if (score < x.risk.minScore) return null;
  const mid = (lo + hi) / 2;
  const stop = dir === "long" ? invalidation - x.risk.stopBufferAtr * x.atrNow : invalidation + x.risk.stopBufferAtr * x.atrNow;
  const dist = Math.abs(mid - stop);
  if (dist < 0.3 * x.atrNow || dist > 6 * x.atrNow) return null; // stop absurdly tight or wide
  const sign = dir === "long" ? 1 : -1;
  const rr = x.risk.rewardRisk;
  const setup: Setup = {
    strategy, direction: dir, zoneType, entryLow: lo, entryHigh: hi, stop,
    targets: [mid + sign * rr * dist, mid + sign * (rr + 1) * dist], rewardRisk: rr,
    score, factors, reasons, invalidation: invalidationText
  };
  return { outcome: "setup", setup, notes: [] };
}

const refZone = (x: Ctx) => [x.last.c, x.last.c] as const;
const strongVolume = (x: Ctx, c: Candle) => x.hasVolume && c.v > 1.5 * x.avgVol;

function trendFollowing(x: Ctx): StrategyResult {
  const fastN = Number(x.settings.fastEma), slowN = Number(x.settings.slowEma);
  const fast = ema(x.c.map((k) => k.c), fastN), slow = ema(x.c.map((k) => k.c), slowN);
  const i = x.n - 1, nf = fast[i], ns = slow[i];
  if (!Number.isFinite(nf) || !Number.isFinite(ns) || !Number.isFinite(slow[i - 10])) return noSetup("Not enough data to compute the EMAs.");
  const dir: Direction | null = nf > ns && x.last.c > ns ? "long" : nf < ns && x.last.c < ns ? "short" : null;
  if (!dir) return noSetup("Fast and slow EMAs are not aligned with price: no clear trend.");
  const s = dir === "long" ? 1 : -1;
  const near = Math.abs(x.last.c - nf) <= 1 * x.atrNow;
  if (x.settings.pullback === "near_fast" && !near) return noSetup(`Trend is ${dir === "long" ? "up" : "down"}, but price is not pulled back near the ${fastN} EMA (waiting for a pullback).`);
  const factors = [
    f("EMAs aligned with price", 30, true),
    f("Slow EMA sloping with the trend", 20, (slow[i] - slow[i - 10]) * s > 0),
    f("Price near the fast EMA", 25, near),
    f("Last candle closes with the trend", 15, (x.last.c - x.last.o) * s > 0),
    f("Trend spread > 0.5 ATR", 10, (nf - ns) * s > 0.5 * x.atrNow)
  ];
  const [lo, hi] = refZone(x);
  return build(x, "trend_following", dir, "reference", lo, hi, x.last.c - s * 1.5 * x.atrNow, factors,
    [`${fastN} EMA ${dir === "long" ? "above" : "below"} ${slowN} EMA with price on the same side.`, `Stop reference is 1.5 ATR from price.`],
    `The idea is wrong if price closes ${dir === "long" ? "below" : "above"} the stop level or the EMAs cross back.`) ?? noSetup("Trend found but the score is below your minimum or the stop would be unreasonable.");
}

function breakoutRetest(x: Ctx): StrategyResult {
  const L = Number(x.settings.lookback), tol = Number(x.settings.retestTolerance) * x.atrNow;
  const n = x.n;
  for (let j = n - 2; j >= n - 12 && j > L; j--) {
    const prior = x.c.slice(j - L, j);
    const hi = Math.max(...prior.map((k) => k.h)), lo = Math.min(...prior.map((k) => k.l));
    for (const dir of ["long", "short"] as Direction[]) {
      const level = dir === "long" ? hi : lo, s = dir === "long" ? 1 : -1;
      const bk = x.c[j];
      if ((bk.c - level) * s < 0.3 * x.atrNow) continue;
      const after = x.c.slice(j + 1);
      if (after.some((k) => (k.c - level) * s < 0)) continue; // closed back through the level: failed
      let retest = -1;
      after.forEach((k, idx) => { if ((dir === "long" ? k.l <= level + tol : k.h >= level - tol)) retest = j + 1 + idx; });
      if (retest < 0 || n - 1 - retest > 2) continue;
      const rs = x.c.slice(j + 1);
      const inv = dir === "long" ? Math.min(level, ...rs.map((k) => k.l)) : Math.max(level, ...rs.map((k) => k.h));
      const [zlo, zhi] = dir === "long" ? [level, level + tol] : [level - tol, level];
      const side = trendSide(x);
      const factors = [
        f("Close beyond the range by > 0.3 ATR", 25, true),
        f("Retest held the level", 30, true),
        f("Retest is recent", 15, n - 1 - retest <= 1),
        f("Aligned with EMA 50/200 trend", 20, side === dir),
        f("Breakout candle had high volume", x.hasVolume ? 10 : 0, strongVolume(x, bk))
      ];
      const r = build(x, "breakout_retest", dir, "zone", zlo, zhi, inv, factors,
        [`Closed ${dir === "long" ? "above" : "below"} the ${L}-candle range edge at ${fmt(level)}, then retested it and held.`],
        `Wrong if price closes ${dir === "long" ? "below" : "above"} ${fmt(level)} again.`);
      if (r) return r;
    }
  }
  return noSetup("No recent breakout with a held retest.");
}

function maConfluence(x: Ctx): StrategyResult {
  const k = Number(x.settings.slopeBars), i = x.n - 1;
  const [a, b, c] = [x.e20[i], x.e50[i], x.e200[i]];
  if (![a, b, c, x.e200[i - k]].every(Number.isFinite)) return noSetup("Not enough data for the 200 EMA.");
  const dir: Direction | null = a > b && b > c ? "long" : a < b && b < c ? "short" : null;
  if (!dir) return noSetup("EMA 20/50/200 are not stacked in order.");
  const s = dir === "long" ? 1 : -1;
  const factors = [
    f("EMAs stacked in order", 35, true),
    f("All EMAs sloping with the trend", 25, (a - x.e20[i - k]) * s > 0 && (b - x.e50[i - k]) * s > 0 && (c - x.e200[i - k]) * s > 0),
    f("Price on the right side of the 20 EMA", 15, (x.last.c - a) * s > 0),
    f("EMA 20/50 spacing meets your minimum", 15, (a - b) * s >= Number(x.settings.minSpacing) * x.atrNow),
    f("Price within 1.5 ATR of the 20 EMA (not stretched)", 10, Math.abs(x.last.c - a) <= 1.5 * x.atrNow)
  ];
  const [lo, hi] = refZone(x);
  return build(x, "ma_confluence", dir, "reference", lo, hi, dir === "long" ? Math.min(b, x.last.c - x.atrNow) : Math.max(b, x.last.c + x.atrNow), factors,
    [`EMA 20 ${dir === "long" ? ">" : "<"} 50 ${dir === "long" ? ">" : "<"} 200, all sloping the same way.`],
    `Wrong if price closes ${dir === "long" ? "below" : "above"} the 50 EMA.`) ?? noSetup("EMAs stacked, but the score or stop distance did not meet your settings.");
}

function rsiConfirmation(x: Ctx): StrategyResult {
  const lvl = Number(x.settings.level), per = Number(x.settings.period), i = x.n - 1;
  const r = rsi(x.c.map((k) => k.c), per);
  if (!Number.isFinite(x.e200[i]) || !Number.isFinite(r[i])) return noSetup("Not enough data.");
  const side = trendSide(x);
  if (!side) return noSetup("No EMA 50/200 trend to pull back within.");
  const s = side === "long" ? 1 : -1, level = side === "long" ? lvl : 100 - lvl;
  let crossed = false;
  for (let k = i; k >= i - 2; k--) {
    if (side === "long" ? r[k - 1] <= level && r[k] > level : r[k - 1] >= level && r[k] < level) crossed = true;
  }
  if (!crossed) return noSetup(`Trend is ${side === "long" ? "up" : "down"}; RSI has not just turned back from ${level}.`);
  const factors = [
    f("EMA 50/200 trend", 30, true),
    f("RSI turned back from the extreme", 30, true),
    f("RSI moving with the trend now", 15, (r[i] - r[i - 1]) * s > 0),
    f("Last candle closes with the trend", 15, (x.last.c - x.last.o) * s > 0),
    f("Price on the right side of the 50 EMA", 10, (x.last.c - x.e50[i]) * s > 0)
  ];
  const [lo, hi] = refZone(x);
  const swing = side === "long" ? Math.min(...x.c.slice(-6).map((k) => k.l)) : Math.max(...x.c.slice(-6).map((k) => k.h));
  return build(x, "rsi_confirmation", side, "reference", lo, hi, swing, factors,
    [`RSI(${per}) turned back through ${level} within the uptrend/downtrend defined by EMA 50/200.`],
    `Wrong if price takes out the recent swing at ${fmt(swing)}.`) ?? noSetup("RSI signal found but it did not meet your score or stop limits.");
}

function pickRecent(fs: Finding[], dir?: Direction): Finding | undefined {
  return fs.filter((q) => !dir || q.direction === dir).sort((a, b) => b.index - a.index)[0];
}

function liquiditySweep(x: Ctx): StrategyResult {
  const minWick = Number(x.settings.minWick) * x.atrNow;
  const side = trendSide(x);
  const all = findSweeps(x.c, x.atrNow, 3).filter((q) => {
    const c = x.c[q.index];
    const wick = q.direction === "short" ? c.h - Math.max(c.o, c.c) : Math.min(c.o, c.c) - c.l;
    return wick >= minWick && (x.settings.trendFilter !== "with_trend" || side === q.direction);
  });
  const q = pickRecent(all);
  if (!q) return noSetup("No qualifying liquidity sweep in the last 3 candles.");
  const c = x.c[q.index];
  const factors = [
    f("Closed back inside the swept level", 30, true),
    f("Wick at least your minimum size", 25, true),
    f("Sweep is on the latest candles", 15, q.index >= x.n - 2),
    f("Aligned with EMA 50/200 trend", 20, side === q.direction),
    f("Sweep candle had high volume", x.hasVolume ? 10 : 0, strongVolume(x, c))
  ];
  return build(x, "liquidity_sweep", q.direction, "zone", q.zoneLow, q.zoneHigh, q.invalidation, factors, [q.detail],
    `Wrong if price trades ${q.direction === "long" ? "below" : "above"} the sweep extreme at ${fmt(q.invalidation)}.`) ?? noSetup("Sweep found but the score or stop distance did not meet your settings.");
}

function fairValueGap(x: Ctx): StrategyResult {
  const side = trendSide(x);
  const fs = findFVGs(x.c, x.atrNow, Number(x.settings.minGap)).filter((q) => touchesZone(x.last, q.zoneLow, q.zoneHigh, 0) &&
    (x.settings.trendFilter !== "with_trend" || side === q.direction));
  const q = pickRecent(fs);
  if (!q) return noSetup("No unfilled Fair Value Gap is being tested right now.");
  const factors = [
    f("Gap not fully filled", 25, true),
    f("Price is inside the gap now", 30, true),
    f("Gap formed within the last 15 candles", 15, q.index >= x.n - 15),
    f("Aligned with EMA 50/200 trend", 20, side === q.direction),
    f("Gap at least 1 ATR wide", 10, q.zoneHigh - q.zoneLow >= x.atrNow)
  ];
  return build(x, "fair_value_gap", q.direction, "zone", q.zoneLow, q.zoneHigh, q.invalidation, factors, [q.detail],
    `Wrong if price closes ${q.direction === "long" ? "below" : "above"} ${fmt(q.invalidation)}, fully filling the gap.`) ?? noSetup("Gap found but the score or stop distance did not meet your settings.");
}

function structure(x: Ctx): StrategyResult {
  const side = trendSide(x);
  const kind = String(x.settings.kind);
  const fs = findStructure(x.c).filter((q) => (kind === "any" || q.kind === kind) && touchesZone(x.last, q.zoneLow, q.zoneHigh, 0.25 * x.atrNow));
  const q = pickRecent(fs);
  if (!q) return noSetup("No recent structure break with price back in its pullback zone.");
  const factors = [
    f("Structure break confirmed by a close", 40, true),
    f("Price pulled back into the 38–62% zone", 30, true),
    f("Break is recent", 10, q.index >= x.n - 8),
    f("Aligned with EMA 50/200 trend", 20, side === q.direction)
  ];
  return build(x, "bos_choch", q.direction, "zone", q.zoneLow, q.zoneHigh, q.invalidation, factors, [q.detail],
    `Wrong if price takes out ${fmt(q.invalidation)}, the origin of the move.`) ?? noSetup("Break found but the score or stop distance did not meet your settings.");
}

function orderBlock(x: Ctx): StrategyResult {
  const disp = Number(x.settings.displacement), side = trendSide(x);
  const fs = findOrderBlocks(x.c, x.atrNow, disp).filter((q) => touchesZone(x.last, q.zoneLow, q.zoneHigh, 0));
  const q = pickRecent(fs);
  if (!q) return noSetup("No unmitigated order block is being tested right now.");
  const d = x.c[q.index];
  const factors = [
    f("Order block not closed through", 30, true),
    f("Price is inside the block now", 30, true),
    f("Displacement well beyond your minimum", 15, Math.abs(d.c - d.o) >= (disp + 0.5) * x.atrNow),
    f("Aligned with EMA 50/200 trend", 15, side === q.direction),
    f("Block formed within the last 25 candles", 10, q.index >= x.n - 25)
  ];
  return build(x, "order_block", q.direction, "zone", q.zoneLow, q.zoneHigh, q.invalidation, factors, [q.detail],
    `Wrong if price closes ${q.direction === "long" ? "below" : "above"} the block at ${fmt(q.invalidation)}.`) ?? noSetup("Order block found but the score or stop distance did not meet your settings.");
}

function supplyDemand(x: Ctx): StrategyResult {
  const imp = Number(x.settings.impulse), side = trendSide(x);
  const fs = findSupplyDemand(x.c, x.atrNow, imp).filter((q) => touchesZone(x.last, q.zoneLow, q.zoneHigh, 0));
  const q = pickRecent(fs);
  if (!q) return noSetup("No fresh supply/demand zone is being tested right now.");
  const factors = [
    f("Fresh zone (not revisited since)", 30, true),
    f("Price is inside the zone now", 30, true),
    f("Strong impulse away from the base", 15, Math.abs(x.c[q.index].c - x.c[q.index].o) >= (imp + 0.5) * x.atrNow),
    f("Aligned with EMA 50/200 trend", 15, side === q.direction),
    f("Zone formed within the last 30 candles", 10, q.index >= x.n - 30)
  ];
  return build(x, "supply_demand", q.direction, "zone", q.zoneLow, q.zoneHigh, q.invalidation, factors, [q.detail],
    `Wrong if price closes beyond the zone at ${fmt(q.invalidation)}.`) ?? noSetup("Zone found but the score or stop distance did not meet your settings.");
}

function smcIct(x: Ctx): StrategyResult {
  const minFactors = Number(x.settings.minFactors);
  const sweeps = findSweeps(x.c, x.atrNow, 12);
  const struct = findStructure(x.c, 15);
  const fvgs = findFVGs(x.c, x.atrNow, 0.3);
  const obs = findOrderBlocks(x.c, x.atrNow, 1.5);
  let best: StrategyResult | null = null, bestScore = -1;
  let sawConfluenceNoZone = false;
  for (const dir of ["long", "short"] as Direction[]) {
    const sw = pickRecent(sweeps, dir), st = pickRecent(struct, dir);
    const fv = pickRecent(fvgs.filter((q) => touchesZone(x.last, q.zoneLow, q.zoneHigh, 0)), dir);
    const ob = pickRecent(obs.filter((q) => touchesZone(x.last, q.zoneLow, q.zoneHigh, 0)), dir);
    if (!st) continue;
    const factors = [
      f(st.kind === "choch" ? "Change of character (CHoCH)" : "Break of structure (BOS)", 30, true),
      f("Liquidity sweep in the same direction", 25, !!sw),
      f("Price inside a Fair Value Gap", 20, !!fv),
      f("Price inside an order block", 25, !!ob)
    ];
    const met = factors.filter((q) => q.met).length;
    const zone = ob ?? fv;
    if (met < minFactors) continue;
    if (!zone) { sawConfluenceNoZone = true; continue; }
    const reasons = [st.detail, ...(sw ? [sw.detail] : []), ...(fv ? [fv.detail] : []), ...(ob ? [ob.detail] : [])];
    const r = build(x, "smc_ict", dir, "zone", zone.zoneLow, zone.zoneHigh, zone.invalidation, factors, reasons,
      `Wrong if price closes ${dir === "long" ? "below" : "above"} ${fmt(zone.invalidation)}.`);
    if (r && r.outcome === "setup" && r.setup.score > bestScore) { best = r; bestScore = r.setup.score; }
  }
  if (best) return best;
  return noSetup(sawConfluenceNoZone ? "Several factors agree, but price is not inside a gap or order block yet." : `Fewer than ${minFactors} confluence factors are present.`);
}

const RUNNERS: Record<string, (x: Ctx) => StrategyResult> = {
  trend_following: trendFollowing, breakout_retest: breakoutRetest, ma_confluence: maConfluence,
  rsi_confirmation: rsiConfirmation, liquidity_sweep: liquiditySweep, fair_value_gap: fairValueGap,
  bos_choch: structure, order_block: orderBlock, supply_demand: supplyDemand, smc_ict: smcIct
};

/** Runs one strategy on CLOSED candles (oldest first). Returns "no_setup" when conditions are not met. */
export function runStrategy(slug: string, candles: Candle[], settings: Settings, risk: RiskSettings): StrategyResult {
  const meta = STRATEGY_META[slug];
  const run = RUNNERS[slug];
  if (!meta || !run) return noSetup("Unknown strategy.");
  if (candles.length < meta.minCandles) return noSetup(`Needs at least ${meta.minCandles} candles; only ${candles.length} available.`);
  const closes = candles.map((k) => k.c);
  const a = atr(candles, 14);
  const atrNow = a[a.length - 1];
  if (!Number.isFinite(atrNow) || atrNow <= 0) return noSetup("Volatility could not be measured (flat or invalid data).");
  const vols = candles.slice(-20).map((k) => k.v);
  const avgVol = vols.reduce((s, v) => s + v, 0) / (vols.length || 1);
  const x: Ctx = {
    c: candles, n: candles.length, atrNow, last: candles[candles.length - 1],
    e20: ema(closes, 20), e50: ema(closes, 50), e200: ema(closes, 200),
    hasVolume: avgVol > 0, avgVol, settings, risk
  };
  return run(x);
}
