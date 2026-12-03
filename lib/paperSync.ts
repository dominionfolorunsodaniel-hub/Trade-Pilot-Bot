import { query, queryOne } from "./db";
import { fetchCandles } from "./market";
import { evaluate } from "./paper";

/** Updates up to 4 of a user's unfinished practice trades from fresh candles. */
export async function syncPaper(userId: string): Promise<void> {
  const rows = await query<{ id: string; provider: string; symbol: string; timeframe: string; direction: string; entry: number; stop: number; target: number; created_at: string }>(
    "SELECT id::text, provider, symbol, timeframe, direction, entry, stop, target, created_at FROM paper_trades WHERE user_id=$1 AND status IN ('waiting','open') ORDER BY created_at LIMIT 4", [userId]);
  for (const p of rows) {
    try {
      const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider=$1 AND symbol=$2", [p.provider, p.symbol]);
      const md = await fetchCandles(p.provider, inst!.provider_symbol, p.timeframe, 500);
      const since = new Date(p.created_at).getTime();
      // if history no longer reaches back to the save time, the result cannot be judged honestly
      if (md.candles[0].t > since) continue;
      const s = evaluate({ ...p, since }, md.candles);
      await query("UPDATE paper_trades SET status=$2, r=$3, closed_at=$4 WHERE id=$1::bigint RETURNING id", [p.id, s.status, s.r, s.closedAt ? new Date(s.closedAt).toISOString() : null]);
    } catch { /* try again on the next visit */ }
  }
}
