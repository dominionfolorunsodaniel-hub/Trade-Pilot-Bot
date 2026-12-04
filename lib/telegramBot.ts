/** One-tap Telegram linking and the helper bot's replies. */
import { createHash, timingSafeEqual } from "node:crypto";
import { query, queryOne } from "./db";
import { env, appUrl } from "./config";
import { rateLimit } from "./ratelimit";
import { newLinkCode, unlink } from "./telegram";
import { askAboutTesting } from "./assistant";
import { quality } from "./quality";
import { newsFor } from "./news";
import type { Setup } from "./strategies/types";

export const webhookSecret = (token: string) => createHash("sha256").update(`webhook:${token}`).digest("hex");

export function secretOk(given: string | null): boolean {
  const token = env("TELEGRAM_BOT_TOKEN");
  if (!token || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(webhookSecret(token));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function telegramApi(method: string, body: Record<string, unknown>): Promise<any> {
  const token = env("TELEGRAM_BOT_TOKEN");
  if (!token) throw new Error("Telegram is not configured");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  const j = await res.json();
  if (!j.ok) throw new Error("Telegram request failed");
  return j.result;
}

/** Points the bot at this website and returns a personal one-tap link (valid 15 minutes, single use). */
export async function connectUrl(userId: string): Promise<string> {
  if (!appUrl().startsWith("https://")) throw new Error("APP_URL must be the https address of the website");
  const me = await telegramApi("getMe", {});
  await telegramApi("setWebhook", { url: `${appUrl()}/api/telegram/webhook`, secret_token: webhookSecret(env("TELEGRAM_BOT_TOKEN")!), allowed_updates: ["message"] });
  return `https://t.me/${me.username}?start=${await newLinkCode(userId)}`;
}

const HELP = "Commands:\n/latest - newest setup with my guidance\n/status - your bots\n/stop - stop alerts\nOr just ask me a trading question.";

export async function handleMessage(chatId: string, text: string): Promise<string> {
  const [command, arg] = text.trim().split(/\s+/, 2);
  if (command === "/start" && arg) {
    const row = await queryOne<{ user_id: string }>("SELECT user_id::text FROM user_telegram WHERE link_code=$1 AND chat_id IS NULL AND updated_at > NOW() - INTERVAL '15 minutes'", [arg]);
    if (!row) return "That link has expired or was already used. Open the Telegram page on the website and tap Connect again.";
    // one chat receives alerts for one account only
    await query("DELETE FROM user_telegram WHERE chat_id=$1 RETURNING user_id", [chatId]);
    await query("UPDATE user_telegram SET chat_id=$2, link_code=link_code || '-used', updated_at=NOW() WHERE user_id=$1::uuid RETURNING user_id", [row.user_id, chatId]);
    return `✅ Connected. New setups from your running bots will arrive here.\n\n${HELP}`;
  }
  const linked = await queryOne<{ user_id: string }>("SELECT t.user_id::text FROM user_telegram t JOIN app_users u ON u.id=t.user_id WHERE t.chat_id=$1 AND NOT u.disabled", [chatId]);
  if (!linked) return `Connect your account first: ${appUrl()}/dashboard/telegram`;
  if (!(await rateLimit(`tg:${chatId}`, 10, 60))) return "Too many messages. Wait a minute.";
  const uid = linked.user_id;
  if (command === "/stop") { await unlink(uid); return "Alerts stopped. Connect again from the website any time."; }
  if (command === "/status") {
    const bots = await query<{ name: string; status: string; last_scan_at: string | null }>("SELECT name, status, last_scan_at FROM bot_profiles WHERE user_id=$1::uuid ORDER BY created_at LIMIT 20", [uid]);
    return bots.length ? bots.map((b) => `${b.name}: ${b.status}, last scan ${b.last_scan_at ? new Date(b.last_scan_at).toLocaleString("en-GB", { timeZone: "Africa/Lagos" }) : "never"}`).join("\n") : "You have no bots yet.";
  }
  if (command === "/latest") {
    const a = await queryOne<{ symbol: string; timeframe: string; result: { setup?: Setup } }>("SELECT symbol, timeframe, result FROM analyses WHERE user_id=$1::uuid AND outcome='setup' AND created_at > NOW() - INTERVAL '2 hours' ORDER BY created_at DESC LIMIT 1", [uid]);
    const s = a?.result.setup;
    if (!a || !s) return "No setup in the last 2 hours. Waiting is the right move.";
    return `${a.symbol} ${a.timeframe}: ${s.direction === "long" ? "BUY" : "SELL"}\nEntry ${s.entryLow} - ${s.entryHigh}\nStop ${s.stop}\nTargets ${s.targets.join(" / ")}\n\nGuidance: ${quality(s).label}\n${(await newsFor(a.symbol)).text}\nRisk only a small amount you can afford to lose. No setup guarantees profit.`;
  }
  if (command.startsWith("/")) return HELP;
  try { return await askAboutTesting(text.slice(0, 1500)); } catch { return "I could not answer just now. Try again in a minute."; }
}
