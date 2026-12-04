import { NextResponse } from "next/server";
import { route } from "../../../../lib/http";
import { oneOf } from "../../../../lib/validate";
import { unlink } from "../../../../lib/telegram";
import { connectUrl } from "../../../../lib/telegramBot";
import { HttpError } from "../../../../lib/auth";

export const runtime = "nodejs";

export const POST = route({ auth: "user", verified: true, limit: { name: "telegram", max: 20, seconds: 900 } }, async ({ user, body }) => {
  const action = oneOf(body.action, ["connect", "unlink"] as const, "Action");
  if (action === "unlink") { await unlink(user!.id); return { message: "Telegram disconnected." }; }
  try { return NextResponse.json({ ok: true, url: await connectUrl(user!.id) }); }
  catch (e) {
    console.error("telegram connect:", e instanceof Error ? e.message : "unknown");
    throw new HttpError(503, "Telegram is not ready. The site owner must check TELEGRAM_BOT_TOKEN and APP_URL.");
  }
});
