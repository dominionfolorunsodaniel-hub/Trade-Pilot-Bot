import { queryOne } from "./db";
import { defaultMailer, type Mailer } from "./accounts";
import { appUrl } from "./config";

/** Best-effort email to a bot owner. Never throws; never blocks trading logic. */
export async function notifyUser(userId: string, subject: string, text: string, mail: Mailer = defaultMailer): Promise<void> {
  try {
    const u = await queryOne<{ email: string; email_verified_at: string | null }>("SELECT email, email_verified_at FROM app_users WHERE id = $1 AND NOT disabled", [userId]);
    if (!u?.email_verified_at) return;
    await mail(u.email, subject, `${text}\n\nOpen your dashboard: ${appUrl()}/dashboard/activity\n\nTrade Pilot Bot provides analysis, not financial advice. Trading involves risk of loss.`);
  } catch { /* email is optional */ }
}
