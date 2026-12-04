/** Sunday-evening summary (Lagos time), sent once per user per week by the scheduler. */
import { query } from "./db";
import { syncSignals } from "./signals";
import { summarise } from "./paper";
import { telegramAlert } from "./telegram";
import { notifyUser } from "./notify";

export function weekKey(now = new Date()): string | null {
  const lagos = new Date(now.getTime() + 3600_000);
  return lagos.getUTCDay() === 0 && lagos.getUTCHours() >= 18 ? lagos.toISOString().slice(0, 10) : null;
}

export async function sendWeeklyReports(now = new Date()): Promise<number> {
  const week = weekKey(now);
  if (!week) return 0;
  // one user per pass keeps each scheduler run short
  const users = await query<{ id: string }>(
    "SELECT DISTINCT b.user_id::text AS id FROM bot_profiles b WHERE NOT EXISTS (SELECT 1 FROM app_config c WHERE c.key = 'weekly:' || b.user_id::text AND c.value = $1) LIMIT 1", [week]);
  for (const u of users) {
    const claimed = await query("INSERT INTO app_config (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW() WHERE app_config.value <> $2 RETURNING key", [`weekly:${u.id}`, week]);
    if (!claimed.length) continue;
    await syncSignals(u.id).catch(() => undefined);
    const found = await query<{ n: string }>("SELECT COUNT(*)::text AS n FROM analyses WHERE user_id=$1 AND outcome='setup' AND created_at > NOW() - INTERVAL '7 days'", [u.id]);
    const rs = await query<{ r: number }>("SELECT s.r FROM signal_results s JOIN analyses a ON a.id=s.analysis_id WHERE s.user_id=$1 AND s.status IN ('win','loss') AND a.created_at > NOW() - INTERVAL '7 days' ORDER BY a.created_at", [u.id]);
    const s = summarise(rs.map((x) => Number(x.r)), 0.1);
    const text = `Weekly report\nSetups found: ${found[0]?.n ?? 0}\nJudged: ${s.trades} (wins ${s.wins}, losses ${s.losses})\nTotal after estimated costs: ${s.totalR} R\nWorst drop: ${s.maxDrawdownR} R\nSome setups may not be judged yet. Paper estimates, not real fills.`;
    await telegramAlert(u.id, text);
    await notifyUser(u.id, "Trade Pilot Bot: your weekly report", text);
  }
  return users.length;
}
