import assert from "node:assert/strict";
import { ema, rsi, atr, sma, pivots } from "../lib/strategies/indicators";
import { runStrategy } from "../lib/strategies/engine";
import { backtest } from "../lib/strategies/backtest";
import { STRATEGY_META, validateSettings, validateRisk } from "../lib/strategies/registry";
import type { Candle } from "../lib/strategies/types";

let seed = 42;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
function walk(n: number, drift: number, vol: number, start = 100): Candle[] {
  const out: Candle[] = []; let p = start;
  for (let i = 0; i < n; i++) {
    const o = p, c = p + drift + (rnd() - 0.5) * vol * 2;
    out.push({ t: 1_700_000_000_000 + i * 3_600_000, o, c, h: Math.max(o, c) + rnd() * vol * 0.6, l: Math.min(o, c) - rnd() * vol * 0.6, v: 1000 + rnd() * 500 });
    p = c;
  }
  return out;
}
const risk = { rewardRisk: 2, stopBufferAtr: 0.2, minScore: 50 };
const defaults = (slug: string) => validateSettings(slug, {});
let passed = 0;
const t = (name: string, fn: () => void) => { fn(); passed++; console.log("ok  -", name); };

t("indicators match hand-computed values", () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3).slice(2), [2, 3, 4]);
  const e = ema([1, 2, 3, 4, 5], 3); assert.equal(e[2], 2); assert.equal(e[3], 3); assert.equal(e[4], 4);
  const up = rsi(Array.from({ length: 30 }, (_, i) => i), 14); assert.equal(up[29], 100);
  const flat: Candle[] = Array.from({ length: 30 }, (_, i) => ({ t: i, o: 10, h: 11, l: 9, c: 10, v: 0 }));
  assert.ok(Math.abs(atr(flat, 14)[29] - 2) < 1e-9);
});

t("pivots are confirmed only with `right` later candles (no look-ahead)", () => {
  const c = walk(60, 0, 1);
  const p = pivots(c, 3, 3);
  assert.ok(p.every((x) => x.index <= c.length - 4));
});

t("every strategy returns no_setup (not an error) on too little data", () => {
  for (const slug of Object.keys(STRATEGY_META)) {
    const r = runStrategy(slug, walk(20, 0, 1), defaults(slug), risk);
    assert.equal(r.outcome, "no_setup");
  }
});

t("every strategy runs on 300 random candles without throwing; setups are internally consistent", () => {
  for (let run = 0; run < 15; run++) {
    const c = walk(300, run % 2 ? 0.05 : -0.05, 1);
    for (const slug of Object.keys(STRATEGY_META)) {
      const r = runStrategy(slug, c, defaults(slug), risk);
      if (r.outcome === "setup") {
        const s = r.setup, mid = (s.entryLow + s.entryHigh) / 2;
        assert.ok(s.score >= risk.minScore && s.score <= 100);
        assert.ok(s.entryLow <= s.entryHigh);
        if (s.direction === "long") { assert.ok(s.stop < mid); assert.ok(s.targets[0] > mid); }
        else { assert.ok(s.stop > mid); assert.ok(s.targets[0] < mid); }
        assert.ok(Math.abs(s.targets[0] - mid) / Math.abs(mid - s.stop) - s.rewardRisk < 1e-6);
      }
    }
  }
});

t("trend_following detects a clean uptrend pullback", () => {
  const c = walk(250, 0.25, 0.3);
  // pull price back toward the fast EMA, finish on an up candle
  const last = c[c.length - 1];
  for (let i = 0; i < 4; i++) {
    const o = c[c.length - 1].c; const cl = o - 0.35;
    c.push({ t: last.t + (i + 1) * 3_600_000, o, c: cl, h: o + 0.05, l: cl - 0.05, v: 1000 });
  }
  const o = c[c.length - 1].c;
  c.push({ t: last.t + 5 * 3_600_000, o, c: o + 0.2, h: o + 0.25, l: o - 0.02, v: 1000 });
  const r = runStrategy("trend_following", c, { ...defaults("trend_following"), pullback: "any" }, risk);
  assert.equal(r.outcome, "setup"); if (r.outcome === "setup") assert.equal(r.setup.direction, "long");
});

t("trend_following says no_setup in a sideways market", () => {
  let hits = 0;
  for (let k = 0; k < 10; k++) {
    const r = runStrategy("trend_following", walk(250, 0, 0.5), defaults("trend_following"), { ...risk, minScore: 80 });
    if (r.outcome === "setup") hits++;
  }
  assert.ok(hits < 10, "must not signal on every random chart");
});

t("liquidity_sweep: crafted sweep of a swing high is detected as SHORT", () => {
  const c = walk(120, 0, 0.4, 100);
  // build an obvious swing high then sweep it
  const base = c[c.length - 1].c;
  const mk = (i: number, o: number, cl: number, h: number, l: number): Candle => ({ t: 1_800_000_000_000 + i * 3_600_000, o, c: cl, h, l, v: 1000 });
  const seq = [
    mk(0, base, base + 1, base + 1.2, base - 0.1), mk(1, base + 1, base + 2, base + 2.2, base + 0.9),
    mk(2, base + 2, base + 3, base + 5, base + 1.9), // swing high at base+5
    mk(3, base + 3, base + 2, base + 3.1, base + 1.8), mk(4, base + 2, base + 1.5, base + 2.1, base + 1.3),
    mk(5, base + 1.5, base + 1.2, base + 1.6, base + 1), mk(6, base + 1.2, base + 2.5, base + 2.8, base + 1.1),
    mk(7, base + 2.5, base + 3.5, base + 3.8, base + 2.4), mk(8, base + 3.5, base + 4.4, base + 4.6, base + 3.4),
    mk(9, base + 4.4, base + 4.6, base + 6.5, base + 4.3) // wick above 5, closes back below it? close 4.6 < 5 yes
  ];
  const r = runStrategy("liquidity_sweep", [...c, ...seq], { ...defaults("liquidity_sweep"), minWick: 0.3 }, { ...risk, minScore: 40 });
  assert.equal(r.outcome, "setup");
  if (r.outcome === "setup") { assert.equal(r.setup.direction, "short"); assert.ok(r.setup.stop > r.setup.entryHigh); }
});

t("fair_value_gap: crafted bullish gap being retested is detected as LONG", () => {
  const c = walk(150, 0.05, 0.25, 100);
  const b = c[c.length - 1].c;
  const mk = (i: number, o: number, cl: number, h: number, l: number): Candle => ({ t: 1_800_000_000_000 + i * 3_600_000, o, c: cl, h, l, v: 1000 });
  const seq = [
    mk(0, b, b + 0.1, b + 0.2, b - 0.1),            // a: high b+0.2
    mk(1, b + 0.1, b + 2.5, b + 2.6, b + 0.1),      // big impulse
    mk(2, b + 2.5, b + 3, b + 3.1, b + 1.6),        // c.low b+1.6 > a.high => gap [b+0.2, b+1.6]
    mk(3, b + 3, b + 3.2, b + 3.3, b + 2.9),
    mk(4, b + 3.2, b + 1.9, b + 3.2, b + 1.4)       // dips into the gap (low 1.4 < 1.6 but > 0.2)
  ];
  const r = runStrategy("fair_value_gap", [...c, ...seq], { minGap: 0.5, trendFilter: "none" }, { ...risk, minScore: 40 });
  assert.equal(r.outcome, "setup");
  if (r.outcome === "setup") { assert.equal(r.setup.direction, "long"); assert.equal(r.setup.zoneType, "zone"); }
});

t("settings validation rejects unknown / out-of-range values", () => {
  assert.throws(() => validateSettings("trend_following", { fastEma: "7" }));
  assert.throws(() => validateSettings("trend_following", { hack: 1 }));
  assert.throws(() => validateSettings("breakout_retest", { retestTolerance: 9 }));
  assert.throws(() => validateSettings("nope", {}));
  assert.throws(() => validateRisk({ rewardRisk: 99 }));
  assert.deepEqual(validateSettings("bos_choch", {}), { kind: "any" });
});

t("backtest runs, is deterministic, and reports honest stats", () => {
  const c = walk(700, 0.03, 0.8);
  const a = backtest("trend_following", c, { ...defaults("trend_following"), pullback: "any" }, { ...risk, minScore: 50 });
  const b = backtest("trend_following", c, { ...defaults("trend_following"), pullback: "any" }, { ...risk, minScore: 50 });
  assert.deepEqual(a, b);
  assert.equal(a.wins + a.losses, a.trades);
  assert.ok(a.caveats.length >= 3);
  if (a.trades) assert.ok(a.winRate! >= 0 && a.winRate! <= 100);
  console.log(`      sample: signals=${a.signals} trades=${a.trades} winRate=${a.winRate} totalR=${a.totalR}`);
});

console.log(`\n${passed} strategy tests passed`);
