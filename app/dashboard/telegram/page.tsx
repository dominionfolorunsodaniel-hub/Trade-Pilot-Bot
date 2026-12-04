import { DashShell } from "../../../components/DashShell";
import { ActionButton } from "../../../components/Form";
import { pageUser } from "../../../lib/pageAuth";
import { queryOne } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Telegram bot" };

export default async function Telegram() {
  const user = await pageUser();
  const row = await queryOne<{ chat_id: string | null }>("SELECT chat_id FROM user_telegram WHERE user_id=$1", [user.id]);
  return (
    <DashShell user={user} active="/dashboard/telegram" title="Telegram bot">
      <div className="panel"><h2>{row?.chat_id ? "✅ Connected" : "Not connected"}</h2>
        <p>Tap the button, then tap <b>Start</b> in Telegram. Your chat is added automatically. Keep at least one bot running so there is something to alert you about.</p>
        <p><ActionButton endpoint="/api/settings/telegram" body={{ action: "connect" }} label={row?.chat_id ? "Reconnect" : "Connect Telegram"} />{" "}
          {row?.chat_id && <ActionButton endpoint="/api/settings/telegram" body={{ action: "unlink" }} label="Disconnect" danger />}</p>
        <p className="muted small">In the bot you can send /latest, /status, /stop or ask a question. Delivery depends on Telegram and the scanner being online.</p></div>
    </DashShell>
  );
}
