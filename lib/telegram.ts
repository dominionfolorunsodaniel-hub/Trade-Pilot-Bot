import { randomBytes } from "node:crypto";
import { query, queryOne } from "./db";
import { env, appUrl } from "./config";
import { quality } from "./quality";
import { chartPng } from "./chartPng";
import type { Candle } from "./strategies/types";

async function api(method: string, body: Record<string, unknown>): Promise<any> {
  const token = env("TELEGRAM_BOT_TOKEN");
  if (!token) throw new Error("Telegram is not configured");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  const j = await res.json();
  if (!j.ok) throw new Error("Telegram request failed");
  return j.result;
}

export async function newLinkCode(userId: string): Promise<string> {
  const code = `TP-${randomBytes(6).toString("hex")}`;
  await query("INSERT INTO user_telegram (user_id, link_code) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET link_code=$2, chat_id=NULL, updated_at=NOW() RETURNING user_id", [userId, code]);
  return code;
}

/** Finds the private chat that sent this user's code to our bot, proving they own that chat. */
export async function confirmLink(userId: string): Promise<boolean> {
  const row = await queryOne<{ link_code: string }>("SELECT link_code FROM user_telegram WHERE user_id=$1", [userId]);
  if (!row) return false;
  const updates = (await api("getUpdates", { limit: 100, offset: -100 })) as { message?: { text?: string; chat: { id: number; type: string } } }[];
  const hit = updates.find((u) => u.message?.chat.type === "private" && u.message.text?.trim() === row.link_code)?.message;
  if (!hit) return false;
  await query("UPDATE user_telegram SET chat_id=$2, updated_at=NOW() WHERE user_id=$1 RETURNING user_id", [userId, String(hit.chat.id)]);
  await api("sendMessage", { chat_id: hit.chat.id, text: "Telegram alerts are connected to Trade Pilot Bot." });
  return true;
}

export async function unlink(userId: string): Promise<void> {
  await query("DELETE FROM user_telegram WHERE user_id=$1 RETURNING user_id", [userId]);
}

export function formatAlert(symbol: string, timeframe: string, s: { direction: string; score: number; entryLow: number; entryHigh: number; stop: number; targets: number[]; reasons: string[]; invalidation: string }): string {
  return [`TRADE PILOT | ${symbol} ${timeframe}`, `${s.direction === "long" ? "🟢 BUY" : "🔴 SELL"} SETUP`, `Rule score: ${s.score}/100 (not a win probability)`, quality(s).label, "",
    `Entry: ${s.entryLow} – ${s.entryHigh}`, `Stop loss: ${s.stop}`, ...s.targets.map((t, i) => `Target ${i + 1}: ${t}`), "",
    "WHY", ...s.reasons.slice(0, 6).map((r) => `• ${r}`), "", `Cancelled if: ${s.invalidation}`,
    `Chart: https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol.replace("/", ""))}`,
    `Practise it first: ${appUrl()}/dashboard/paper`, "No setup guarantees profit."].join("\n");
}

/** Best effort: never throws and never blocks scanning. */
export async function telegramAlert(userId: string, text: string): Promise<void> {
  try {
    if (!env("TELEGRAM_BOT_TOKEN")) return;
    const r = await queryOne<{ chat_id: string | null }>("SELECT t.chat_id FROM user_telegram t JOIN app_users u ON u.id=t.user_id WHERE t.user_id=$1 AND NOT u.disabled", [userId]);
    if (r?.chat_id) await api("sendMessage", { chat_id: r.chat_id, text: text.slice(0, 3500) });
  } catch { /* alerts are optional */ }
}

/** Sends a chart picture to a linked user. Best effort. */
export async function telegramChart(userId: string, symbol: string, candles: Candle[], s: { entryLow: number; entryHigh: number; stop: number; targets: number[] }): Promise<void> {
  try {
    const token = env("TELEGRAM_BOT_TOKEN");
    if (!token || !candles.length) return;
    const r = await queryOne<{ chat_id: string | null }>("SELECT t.chat_id FROM user_telegram t JOIN app_users u ON u.id=t.user_id WHERE t.user_id=$1 AND NOT u.disabled", [userId]);
    if (!r?.chat_id) return;
    const png = chartPng(candles.slice(-80), [{ price: s.entryLow, color: [232, 200, 120] }, { price: s.entryHigh, color: [232, 200, 120] }, { price: s.stop, color: [255, 109, 125] }, ...s.targets.map((price) => ({ price, color: [69, 214, 160] }))]);
    const form = new FormData();
    form.set("chat_id", r.chat_id);
    form.set("caption", `${symbol}: gold = entry, red dashed = stop, green dashed = target`);
    form.set("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), "chart.png");
    await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
  } catch { /* pictures are optional */ }
}
