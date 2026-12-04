import { DashShell } from "../../../components/DashShell";
import { JsonForm } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { TwoFactor } from "../../../components/TwoFactor";
import { ActionButton } from "../../../components/Form";
import { twoFactorEnabled } from "../../../lib/twofactor";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await pageUser();
  const msgs = await query<{ id: string; subject: string; status: string; created_at: string }>("SELECT id::text, subject, status, created_at FROM support_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", [user.id]);
  const twoFa = await twoFactorEnabled(user.id);
  return (
    <DashShell user={user} active="/dashboard/settings" title="Settings">
      <div className="grid2">
        <div className="panel"><h2>Account</h2>
          <dl className="review"><dt>Email</dt><dd>{user.email}</dd><dt>Name</dt><dd>{user.display_name || "—"}</dd><dt>Email status</dt><dd>{user.email_verified_at ? `Verified ${when(user.email_verified_at)}` : "Not verified"}</dd><dt>Role</dt><dd>{user.role}</dd></dl>
          <JsonForm endpoint="/api/settings/account" submit="Save name" extra={{ action: "name" }} fields={[{ name: "name", label: "Display name", defaultValue: user.display_name }]} /></div>
        <div className="panel"><h2>2-step verification (2FA)</h2><TwoFactor enabled={twoFa} /></div>
        <div className="panel"><h2>Change password</h2>
          <JsonForm endpoint="/api/settings/account" submit="Change password" resetOnSuccess extra={{ action: "password" }} fields={[{ name: "current", label: "Current password", type: "password" }, { name: "next", label: "New password (10+ characters, letters and numbers)", type: "password" }]} /></div>
        <div className="panel"><h2>Alerts & devices</h2>
          <JsonForm endpoint="/api/settings/account" submit="Apply to all my bots" extra={{ action: "alerts" }} fields={[{ name: "email", label: "Email me when my bots find a setup", type: "checkbox", defaultValue: true }]} />
          <p><ActionButton endpoint="/api/settings/account" body={{ action: "signout-others" }} label="Sign out other devices" /></p></div>
        <div className="panel"><h2>Telegram alerts</h2><p className="muted small">Step 1: get a code. Step 2: send it to our bot in a private chat. Step 3: tap “I sent it”.</p>
          <JsonForm endpoint="/api/settings/telegram" submit="1. Get my code" extra={{ action: "code" }} fields={[]} />
          <p><ActionButton endpoint="/api/settings/telegram" body={{ action: "confirm" }} label="3. I sent it" /> <ActionButton endpoint="/api/settings/telegram" body={{ action: "unlink" }} label="Disconnect" /></p></div>
        <div className="panel"><h2>Contact support</h2>
          <JsonForm endpoint="/api/support" submit="Send message" resetOnSuccess fields={[{ name: "subject", label: "Subject" }, { name: "message", label: "How can we help?", type: "textarea" }]} />
          {msgs.length > 0 && <><h3>Your recent messages</h3><ul className="small">{msgs.map((m) => <li key={m.id}>{m.subject} — {m.status} ({when(m.created_at)})</li>)}</ul></>}</div>
      </div>
    </DashShell>
  );
}
