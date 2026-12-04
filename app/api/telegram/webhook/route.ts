import { NextRequest, NextResponse } from "next/server";
import { secretOk, handleMessage, telegramApi } from "../../../../lib/telegramBot";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Called only by Telegram, which proves itself with the secret header set in setWebhook. */
export async function POST(req: NextRequest) {
  if (!secretOk(req.headers.get("x-telegram-bot-api-secret-token"))) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    const u = (await req.json()) as { message?: { text?: string; chat?: { id: number; type: string } } };
    const m = u.message;
    if (m?.text && m.chat?.type === "private") await telegramApi("sendMessage", { chat_id: m.chat.id, text: (await handleMessage(String(m.chat.id), m.text)).slice(0, 3900) });
  } catch (e) { console.error("telegram webhook:", e instanceof Error ? e.message : "unknown"); }
  return NextResponse.json({ ok: true }); // always acknowledge so Telegram does not resend
}
