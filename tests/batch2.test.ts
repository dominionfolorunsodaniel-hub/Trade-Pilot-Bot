import assert from "node:assert/strict";
import { evaluate, summarise } from "../lib/paper";
import { readTimeframe, verdict } from "../lib/mtf";
const c = (t: number, l: number, h: number) => ({ t, o: l, h, l, c: h, v: 1 });
const p = { direction: "long", entry: 100, stop: 95, target: 110, since: 10 };
assert.equal(evaluate(p, [c(1, 90, 120)]).status, "waiting"); // older candles ignored
assert.equal(evaluate(p, [c(10, 99, 111)]).status, "open"); // no target credit on fill candle
assert.deepEqual(evaluate(p, [c(10, 99, 101), c(11, 100, 111)]), { status: "win", r: 2, closedAt: 11 });
assert.equal(evaluate(p, [c(10, 99, 101), c(11, 94, 111)]).status, "loss"); // stop wins ties
assert.equal(evaluate(p, Array.from({ length: 10 }, (_, i) => c(10 + i, 101, 102))).status, "expired");
assert.deepEqual(summarise([2, -1, -1, 2]), { trades: 4, wins: 2, losses: 2, winRate: 50, totalR: 2, maxDrawdownR: 2, enough: false });
const up = Array.from({ length: 200 }, (_, i) => { const x = 100 + i * 0.5 + (i % 4) * 0.4; return { t: i, o: x, h: x + 1, l: x - 1, c: x, v: 1 }; });
const r = ["5min", "15min", "1h"].map((t) => readTimeframe(t, up));
assert.equal(r[0].trend, "up"); assert.notEqual(verdict(r).direction, "down");
assert.equal(verdict(r.map((x) => ({ ...x, trend: "mixed" as const, rsi: 50 }))).direction, "wait");
console.log("batch 2 tests passed");
