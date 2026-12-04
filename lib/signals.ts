import { query, queryOne } from "./db";
import { fetchCandles } from "./market";
import { evaluate } from "./paper";
import type { Setup } from "./strategies/types";

/** Judges up to 4 unfinished signals from real candles. Losses are recorded the same way as wins. */
export async function syncSignals(userId: string): Promise<void> {
  const rows = await query<{ id: string; symbol: string; timeframe: string; provider: string; result: { setup?: Setup }; created_at: string }>(
    `SELECT a.id::text, a.symbol, a.timeframe, b.provider, a.result, a.created_at FROM analyses a JOIN bot_profiles b ON b.id=a.bot_id
       LEFT JOIN signal_results r ON r.analysis_id=a.id
      WHERE a.user_id=$1 AND a.outcome='setup' AND (r.analysis_id IS NULL OR r.status IN ('waiting','open'))
      ORDER BY r.updated_at ASC NULLS FIRST, a.created_at DESC LIMIT 4`, [userId]);
  for (const a of rows) {
    const s = a.result.setup;
    if (!s) continue;
    try {
      const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider=$1 AND symbol=$2", [a.provider, a.symbol]);
      const md = await fetchCandles(a.provider, inst!.provider_symbol, a.timeframe, 1000);
      const since = new Date(a.created_at).getTime();
      const out = md.candles[0].t > since ? { status: "unjudged", r: null } : evaluate({ direction: s.direction, entry: (s.entryLow + s.entryHigh) / 2, stop: s.stop, target: s.targets[0], since }, md.candles);
      await query("INSERT INTO signal_results (analysis_id, user_id, status, r) VALUES ($1::bigint,$2,$3,$4) ON CONFLICT (analysis_id) DO UPDATE SET status=$3, r=$4, updated_at=NOW() RETURNING analysis_id", [a.id, userId, out.status, out.r]);
    } catch { /* retry on a later visit */ }
  }
}
