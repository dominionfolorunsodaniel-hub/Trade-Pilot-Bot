import { route } from "../../../../lib/http";
import { oneOf } from "../../../../lib/validate";
import { newLinkCode, confirmLink, unlink } from "../../../../lib/telegram";
import { HttpError } from "../../../../lib/auth";

export const runtime = "nodejs";

export const POST = route({ auth: "user", verified: true, limit: { name: "telegram", max: 20, seconds: 900 } }, async ({ user, body }) => {
  const action = oneOf(body.action, ["code", "confirm", "unlink"] as const, "Action");
  if (action === "code") return { message: `Now send this exact text to our Telegram bot, then tap "I sent it": ${await newLinkCode(user!.id)}` };
  if (action === "unlink") { await unlink(user!.id); return { message: "Telegram disconnected." }; }
  if (!(await confirmLink(user!.id))) throw new HttpError(400, "Code not found yet. Send it to the bot, wait a few seconds and try again.");
  return { message: "Telegram connected." };
});
