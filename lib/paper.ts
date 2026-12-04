/** Practice trades with no money. Outcomes are judged from real closed candles, conservatively. */
import type { Candle } from "./strategies/types";

export type PaperInput = { direction: string; entry: number; stop: number; target: number; since: number };
export type PaperState = { status: "waiting" | "open" | "win" | "loss" | "expired"; r: number | null; closedAt: number | null };

/** Only candles that OPEN after the trade was saved count. Stop wins ties; no target credit on the fill candle. */
export function evaluate(p: PaperInput, candles: Candle[]): PaperState {
  const long = p.direction === "long", risk = Math.abs(p.entry - p.stop);
  const later = candles.filter((c) => c.t >= p.since);
  let filled = false;
  for (let i = 0; i < later.length; i++) {
    const c = later[i];
    let fillNow = false;
    if (!filled) {
      if (c.l <= p.entry && c.h >= p.entry) { filled = true; fillNow = true; }
      else if (i >= 9) return { status: "expired", r: null, closedAt: c.t };
      else continue;
    }
    if (long ? c.l <= p.stop : c.h >= p.stop) return { status: "loss", r: -1, closedAt: c.t };
    if (!fillNow && (long ? c.h >= p.target : c.l <= p.target)) return { status: "win", r: Math.abs(p.target - p.entry) / risk, closedAt: c.t };
  }
  return { status: filled ? "open" : "waiting", r: null, closedAt: null };
}

/** Summary of closed trades. costR = estimated spread/fees per trade, in units of risk. */
export function summarise(rs: number[], costR = 0) {
  let run = 0, peak = 0, drawdown = 0, wins = 0;
  for (const raw of rs) { const r = raw - costR; if (r > 0) wins++; run += r; peak = Math.max(peak, run); drawdown = Math.max(drawdown, peak - run); }
  const round = (n: number) => Math.round(n * 100) / 100;
  return { trades: rs.length, wins, losses: rs.length - wins, winRate: rs.length ? round((100 * wins) / rs.length) : null, totalR: round(run), maxDrawdownR: round(drawdown), enough: rs.length >= 30 };
}
