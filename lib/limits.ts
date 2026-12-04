import { queryOne } from "./db";

export async function lossStatus(userId: string): Promise<{ max: number; today: number; reached: boolean }> {
  const m = await queryOne<{ max_daily_losses: number }>("SELECT max_daily_losses FROM user_limits WHERE user_id=$1", [userId]);
  const t = await queryOne<{ n: string }>("SELECT COUNT(*)::text AS n FROM paper_trades WHERE user_id=$1 AND status='loss' AND closed_at > date_trunc('day', NOW() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos'", [userId]);
  const max = m?.max_daily_losses ?? 3, today = Number(t?.n ?? 0);
  return { max, today, reached: today >= max };
}
