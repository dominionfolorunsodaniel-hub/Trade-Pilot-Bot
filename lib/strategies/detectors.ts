import type { Candle, Direction } from "./types";
import { pivots } from "./indicators";

/** A price area of interest found by a detector. */
export type Finding = {
  kind: "sweep" | "bos" | "choch" | "fvg" | "ob" | "zone" | "breakout";
  direction: Direction;
  zoneLow: number;
  zoneHigh: number;
  /** Price beyond which the idea is wrong. */
  invalidation: number;
  index: number;
  detail: string;
};

const body = (c: Candle) => Math.abs(c.c - c.o);

/** Does the latest candle trade into (or just touch) the zone? */
export function touchesZone(c: Candle, low: number, high: number, tol: number): boolean {
  return c.l <= high + tol && c.h >= low - tol;
}

/** Liquidity sweeps: a wick beyond a confirmed swing level that closes back inside. */
export function findSweeps(candles: Candle[], atrNow: number, lookback = 10): Finding[] {
  const out: Finding[] = [];
  const piv = pivots(candles, 3, 3);
  const n = candles.length;
  for (let i = Math.max(n - lookback, 10); i < n; i++) {
    const c = candles[i];
    // most recent confirmed pivots before candle i
    const prior = piv.filter((p) => p.index < i - 1);
    const sh = [...prior].reverse().find((p) => p.type === "high");
    const sl = [...prior].reverse().find((p) => p.type === "low");
    if (sh && c.h > sh.price && c.c < sh.price && c.h - Math.max(c.o, c.c) >= 0.3 * atrNow) {
      out.push({ kind: "sweep", direction: "short", zoneLow: Math.min(c.c, sh.price), zoneHigh: sh.price, invalidation: c.h, index: i,
        detail: `Price wicked above the swing high at ${fmt(sh.price)} and closed back below it (possible stop run).` });
    }
    if (sl && c.l < sl.price && c.c > sl.price && Math.min(c.o, c.c) - c.l >= 0.3 * atrNow) {
      out.push({ kind: "sweep", direction: "long", zoneLow: sl.price, zoneHigh: Math.max(c.c, sl.price), invalidation: c.l, index: i,
        detail: `Price wicked below the swing low at ${fmt(sl.price)} and closed back above it (possible stop run).` });
    }
  }
  return out;
}

/** Fair Value Gaps that have not been fully filled since they formed. */
export function findFVGs(candles: Candle[], atrNow: number, minGapAtr: number, lookback = 30): Finding[] {
  const out: Finding[] = [];
  const n = candles.length;
  for (let i = Math.max(n - lookback, 2); i < n; i++) {
    const a = candles[i - 2], mid = candles[i - 1], c = candles[i];
    if (c.l > a.h && c.l - a.h >= minGapAtr * atrNow && body(mid) >= 0.8 * atrNow) {
      const filled = candles.slice(i + 1).some((x) => x.l <= a.h);
      if (!filled) out.push({ kind: "fvg", direction: "long", zoneLow: a.h, zoneHigh: c.l, invalidation: a.h, index: i,
        detail: `Bullish gap between ${fmt(a.h)} and ${fmt(c.l)} has not been fully filled.` });
    }
    if (c.h < a.l && a.l - c.h >= minGapAtr * atrNow && body(mid) >= 0.8 * atrNow) {
      const filled = candles.slice(i + 1).some((x) => x.h >= a.l);
      if (!filled) out.push({ kind: "fvg", direction: "short", zoneLow: c.h, zoneHigh: a.l, invalidation: a.l, index: i,
        detail: `Bearish gap between ${fmt(c.h)} and ${fmt(a.l)} has not been fully filled.` });
    }
  }
  return out;
}

/**
 * Market-structure breaks. A close beyond the latest confirmed swing is a BOS if it
 * continues the prior trend and a CHoCH if it reverses it.
 */
export function findStructure(candles: Candle[], lookback = 12): Finding[] {
  const out: Finding[] = [];
  const piv = pivots(candles, 3, 3);
  const n = candles.length;
  let trend: "up" | "down" | null = null;
  let brokenHigh = -1, brokenLow = -1;
  for (let i = 8; i < n; i++) {
    const prior = piv.filter((p) => p.index < i - 3);
    const sh = [...prior].reverse().find((p) => p.type === "high");
    const sl = [...prior].reverse().find((p) => p.type === "low");
    const c = candles[i];
    if (sh && sh.index !== brokenHigh && c.c > sh.price) {
      brokenHigh = sh.index;
      const kind = trend === "down" ? "choch" : "bos";
      const origin = [...prior].reverse().find((p) => p.type === "low" && p.index < i);
      if (origin && i >= n - lookback) {
        const legHigh = Math.max(...candles.slice(sh.index, i + 1).map((x) => x.h));
        const leg = legHigh - origin.price;
        out.push({ kind, direction: "long", zoneLow: legHigh - 0.62 * leg, zoneHigh: legHigh - 0.38 * leg, invalidation: origin.price, index: i,
          detail: `Close above the swing high at ${fmt(sh.price)} — a ${kind === "choch" ? "change of character (reversal signal)" : "break of structure (continuation)"}. Pullback zone is the 38–62% retracement of the leg.` });
      }
      trend = "up";
    } else if (sl && sl.index !== brokenLow && c.c < sl.price) {
      brokenLow = sl.index;
      const kind = trend === "up" ? "choch" : "bos";
      const origin = [...prior].reverse().find((p) => p.type === "high" && p.index < i);
      if (origin && i >= n - lookback) {
        const legLow = Math.min(...candles.slice(sl.index, i + 1).map((x) => x.l));
        const leg = origin.price - legLow;
        out.push({ kind, direction: "short", zoneLow: legLow + 0.38 * leg, zoneHigh: legLow + 0.62 * leg, invalidation: origin.price, index: i,
          detail: `Close below the swing low at ${fmt(sl.price)} — a ${kind === "choch" ? "change of character (reversal signal)" : "break of structure (continuation)"}. Pullback zone is the 38–62% retracement of the leg.` });
      }
      trend = "down";
    }
  }
  return out;
}

/** Order blocks: last opposite candle before a displacement that breaks recent structure. */
export function findOrderBlocks(candles: Candle[], atrNow: number, dispAtr: number, lookback = 40): Finding[] {
  const out: Finding[] = [];
  const n = candles.length;
  for (let d = Math.max(n - lookback, 12); d < n - 1; d++) {
    const c = candles[d];
    const prevHigh = Math.max(...candles.slice(d - 10, d).map((x) => x.h));
    const prevLow = Math.min(...candles.slice(d - 10, d).map((x) => x.l));
    if (c.c > c.o && body(c) >= dispAtr * atrNow && c.c > prevHigh) {
      for (let k = d - 1; k >= Math.max(d - 5, 0); k--) {
        if (candles[k].c < candles[k].o) {
          const ob = candles[k];
          const mitigated = candles.slice(d + 1).some((x) => x.c < ob.l);
          if (!mitigated) out.push({ kind: "ob", direction: "long", zoneLow: ob.l, zoneHigh: ob.h, invalidation: ob.l, index: d,
            detail: `Bullish order block ${fmt(ob.l)}–${fmt(ob.h)}: last down candle before a strong move that broke recent highs.` });
          break;
        }
      }
    } else if (c.c < c.o && body(c) >= dispAtr * atrNow && c.c < prevLow) {
      for (let k = d - 1; k >= Math.max(d - 5, 0); k--) {
        if (candles[k].c > candles[k].o) {
          const ob = candles[k];
          const mitigated = candles.slice(d + 1).some((x) => x.c > ob.h);
          if (!mitigated) out.push({ kind: "ob", direction: "short", zoneLow: ob.l, zoneHigh: ob.h, invalidation: ob.h, index: d,
            detail: `Bearish order block ${fmt(ob.l)}–${fmt(ob.h)}: last up candle before a strong move that broke recent lows.` });
          break;
        }
      }
    }
  }
  return out;
}

/** Supply/demand: a tight base (1–3 small candles) followed by an impulsive candle, zone not revisited since. */
export function findSupplyDemand(candles: Candle[], atrNow: number, impulseAtr: number, lookback = 50): Finding[] {
  const out: Finding[] = [];
  const n = candles.length;
  for (let imp = Math.max(n - lookback, 5); imp < n - 1; imp++) {
    const c = candles[imp];
    if (body(c) < impulseAtr * atrNow) continue;
    for (const len of [1, 2, 3]) {
      const base = candles.slice(imp - len, imp);
      if (base.length < len || base.some((b) => b.h - b.l > 0.7 * atrNow)) continue;
      const low = Math.min(...base.map((b) => b.l)), high = Math.max(...base.map((b) => b.h));
      if (c.c > c.o && c.c > high + 0.5 * atrNow) {
        const revisited = candles.slice(imp + 1, n - 1).some((x) => x.l <= high);
        if (!revisited) out.push({ kind: "zone", direction: "long", zoneLow: low, zoneHigh: high, invalidation: low, index: imp,
          detail: `Demand zone ${fmt(low)}–${fmt(high)}: a tight base followed by a strong rally, not revisited since.` });
      } else if (c.c < c.o && c.c < low - 0.5 * atrNow) {
        const revisited = candles.slice(imp + 1, n - 1).some((x) => x.h >= low);
        if (!revisited) out.push({ kind: "zone", direction: "short", zoneLow: low, zoneHigh: high, invalidation: high, index: imp,
          detail: `Supply zone ${fmt(low)}–${fmt(high)}: a tight base followed by a strong drop, not revisited since.` });
      }
      break;
    }
  }
  return out;
}

export function fmt(n: number): string {
  const abs = Math.abs(n);
  return n.toFixed(abs >= 1000 ? 2 : abs >= 10 ? 3 : 5);
}
