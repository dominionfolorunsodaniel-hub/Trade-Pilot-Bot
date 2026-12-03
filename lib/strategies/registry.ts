import type { OptionDef, Settings, StrategyMeta } from "./types";

const yesNo = (key: string, label: string, def: string, help: string): OptionDef => ({
  key, label, type: "select", default: def, help,
  choices: [{ value: "none", label: "No filter" }, { value: "with_trend", label: "Only trade with the EMA 50/200 trend" }]
});

/**
 * Strategy definitions: instructions, configuration options and data needs.
 * Plan requirement and enabled flag live in the database (editable by admin).
 */
export const STRATEGY_META: Record<string, StrategyMeta> = {
  trend_following: {
    slug: "trend_following", minCandles: 120, supportsZones: false,
    requiredData: "OHLC candles (at least 120)",
    instructions: "Signals appear when the fast EMA is above (long) or below (short) the slow EMA, the slow EMA is sloping the same way, and price has pulled back near the fast EMA. It trades continuation, so it struggles in sideways markets.",
    options: [
      { key: "fastEma", label: "Fast EMA", type: "select", default: "20", help: "Shorter = more signals, more noise.", choices: [{ value: "9", label: "9" }, { value: "20", label: "20" }, { value: "21", label: "21" }] },
      { key: "slowEma", label: "Slow EMA", type: "select", default: "50", help: "Defines the trend direction.", choices: [{ value: "50", label: "50" }, { value: "100", label: "100" }] },
      { key: "pullback", label: "Entry timing", type: "select", default: "near_fast", help: "Require a pullback to the fast EMA, or accept any aligned trend.", choices: [{ value: "near_fast", label: "Wait for pullback to fast EMA" }, { value: "any", label: "Any aligned trend" }] }
    ]
  },
  breakout_retest: {
    slug: "breakout_retest", minCandles: 80, supportsZones: true,
    requiredData: "OHLC candles (at least 80); volume improves the score when the provider supplies it",
    instructions: "Looks for a candle close beyond the recent range high/low, then price returning to test the broken level and holding it. The entry zone is the area just beyond the broken level.",
    options: [
      { key: "lookback", label: "Range length", type: "select", default: "30", help: "Number of candles that define the range.", choices: [{ value: "20", label: "20 candles" }, { value: "30", label: "30 candles" }, { value: "50", label: "50 candles" }] },
      { key: "retestTolerance", label: "Retest tolerance (ATR)", type: "number", min: 0.1, max: 1, step: 0.05, default: 0.3, help: "How far from the level a retest may start." }
    ]
  },
  ma_confluence: {
    slug: "ma_confluence", minCandles: 260, supportsZones: false,
    requiredData: "OHLC candles (at least 260)",
    instructions: "Requires EMA 20, 50 and 200 stacked in order and all sloping the same way, with price not stretched far from the 20 EMA. A strict filter: expect long periods with no signal.",
    options: [
      { key: "slopeBars", label: "Slope check (candles)", type: "select", default: "10", help: "EMAs must be rising/falling versus this many candles ago.", choices: [{ value: "5", label: "5" }, { value: "10", label: "10" }] },
      { key: "minSpacing", label: "Minimum EMA 20/50 spacing (ATR)", type: "number", min: 0, max: 3, step: 0.1, default: 0.3, help: "Avoids flat, tangled averages." }
    ]
  },
  rsi_confirmation: {
    slug: "rsi_confirmation", minCandles: 260, supportsZones: false,
    requiredData: "OHLC candles (at least 260)",
    instructions: "In an EMA 50/200 uptrend, waits for RSI to dip to the oversold level and turn back up (mirror for downtrends). It is a pullback strategy and will miss strong one-way moves.",
    options: [
      { key: "level", label: "RSI extreme", type: "select", default: "30", help: "Oversold level for longs; shorts use 100 minus this.", choices: [{ value: "25", label: "25 / 75" }, { value: "30", label: "30 / 70" }, { value: "35", label: "35 / 65" }, { value: "40", label: "40 / 60" }] },
      { key: "period", label: "RSI period", type: "number", min: 5, max: 21, step: 1, default: 14, help: "Standard is 14." }
    ]
  },
  liquidity_sweep: {
    slug: "liquidity_sweep", minCandles: 80, supportsZones: true,
    requiredData: "OHLC candles (at least 80); volume improves the score when available",
    instructions: "Detects a wick through a confirmed swing high/low that closes back inside the range, a possible stop-run reversal. The entry zone runs from the close back to the swept level.",
    options: [
      { key: "minWick", label: "Minimum wick size (ATR)", type: "number", min: 0.3, max: 2, step: 0.1, default: 0.5, help: "Bigger wicks are more convincing." },
      yesNo("trendFilter", "Trend filter", "none", "Optionally trade sweeps only in the direction of the EMA 50/200 trend.")
    ]
  },
  fair_value_gap: {
    slug: "fair_value_gap", minCandles: 120, supportsZones: true,
    requiredData: "OHLC candles (at least 120)",
    instructions: "Finds three-candle imbalances that price has not fully filled and signals when price returns into the gap. The gap itself is the entry zone.",
    options: [
      { key: "minGap", label: "Minimum gap size (ATR)", type: "number", min: 0.2, max: 2, step: 0.1, default: 0.5, help: "Ignores tiny gaps." },
      yesNo("trendFilter", "Trend filter", "with_trend", "Trade gaps only in the direction of the EMA 50/200 trend.")
    ]
  },
  bos_choch: {
    slug: "bos_choch", minCandles: 120, supportsZones: true,
    requiredData: "OHLC candles (at least 120)",
    instructions: "Classifies closes beyond swing points as BOS (continuation) or CHoCH (reversal) and signals on a pullback into the 38–62% retracement zone of the breaking leg.",
    options: [
      { key: "kind", label: "Break type", type: "select", default: "any", help: "Which structure break to act on.", choices: [{ value: "any", label: "BOS or CHoCH" }, { value: "bos", label: "BOS only (continuation)" }, { value: "choch", label: "CHoCH only (reversal)" }] }
    ]
  },
  order_block: {
    slug: "order_block", minCandles: 120, supportsZones: true,
    requiredData: "OHLC candles (at least 120)",
    instructions: "Marks the last opposite candle before a displacement that broke recent structure, ignores blocks that price has closed through, and signals when price returns into the block.",
    options: [
      { key: "displacement", label: "Displacement strength (ATR)", type: "select", default: "1.5", help: "Minimum body size of the impulsive candle.", choices: [{ value: "1.2", label: "1.2 ATR" }, { value: "1.5", label: "1.5 ATR" }, { value: "2", label: "2 ATR" }] }
    ]
  },
  supply_demand: {
    slug: "supply_demand", minCandles: 120, supportsZones: true,
    requiredData: "OHLC candles (at least 120)",
    instructions: "Finds a tight base followed by a strong impulsive candle, treats the base as supply/demand, and signals when price returns to a zone it has not revisited.",
    options: [
      { key: "impulse", label: "Impulse strength (ATR)", type: "select", default: "2", help: "Minimum body size of the move away from the base.", choices: [{ value: "1.5", label: "1.5 ATR" }, { value: "2", label: "2 ATR" }, { value: "2.5", label: "2.5 ATR" }] }
    ]
  },
  smc_ict: {
    slug: "smc_ict", minCandles: 150, supportsZones: true,
    requiredData: "OHLC candles (at least 150)",
    instructions: "Combines a liquidity sweep, a structure break, and a fair value gap / order block in the same direction. The score is the sum of the factors found; price must currently be inside a zone. Rarely fires, by design.",
    options: [
      { key: "minFactors", label: "Minimum confluence factors", type: "select", default: "3", help: "Out of: sweep, structure break, FVG, order block.", choices: [{ value: "2", label: "2 (more signals)" }, { value: "3", label: "3" }, { value: "4", label: "4 (strictest)" }] }
    ]
  }
};

export const ALL_TIMEFRAMES = ["1min", "5min", "15min", "30min", "1h", "4h", "1day"] as const;
export type Timeframe = (typeof ALL_TIMEFRAMES)[number];

export function timeframeMs(tf: string): number {
  const map: Record<string, number> = { "1min": 60e3, "5min": 300e3, "15min": 900e3, "30min": 1800e3, "1h": 3600e3, "4h": 14400e3, "1day": 86400e3 };
  const v = map[tf];
  if (!v) throw new Error(`Unsupported timeframe ${tf}`);
  return v;
}

/** Validates settings for a strategy against its option definitions; returns a clean object. */
export function validateSettings(slug: string, raw: unknown): Settings {
  const meta = STRATEGY_META[slug];
  if (!meta) throw new Error("Unknown strategy");
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const k of Object.keys(input)) {
    if (!meta.options.some((o) => o.key === k)) throw new Error(`Unknown setting: ${k}`);
  }
  const out: Settings = {};
  for (const o of meta.options) {
    const v = input[o.key] ?? o.default;
    if (o.type === "select") {
      if (typeof v !== "string" || !o.choices.some((c) => c.value === v)) throw new Error(`${o.label}: choose one of the listed options`);
      out[o.key] = v;
    } else {
      const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
      if (typeof n !== "number" || !Number.isFinite(n) || n < o.min || n > o.max) throw new Error(`${o.label}: enter a number from ${o.min} to ${o.max}`);
      out[o.key] = n;
    }
  }
  return out;
}

export function validateRisk(raw: unknown): { rewardRisk: number; stopBufferAtr: number; minScore: number } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, def: number, min: number, max: number, name: string) => {
    const n = v === undefined || v === "" ? def : Number(v);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be from ${min} to ${max}`);
    return n;
  };
  return {
    rewardRisk: num(r.rewardRisk, 2, 1, 5, "Reward:risk"),
    stopBufferAtr: num(r.stopBufferAtr, 0.2, 0, 2, "Stop buffer (ATR)"),
    minScore: num(r.minScore, 60, 30, 95, "Minimum score")
  };
}
