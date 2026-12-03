import { DashShell } from "../../../components/DashShell";
import { JsonForm } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await pageUser();
  const msgs = await query<{ id: string; subject: string; status: string; created_at: string }>("SELECT id::text, subject, status, created_at FROM support_messages WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10", [user.id]);
  return (
    <DashShell user={user} active="/dashboard/settings" title="Account & support">
      <div className="grid2">
        <div className="panel"><h2>Account</h2>
          <dl className="review"><dt>Email</dt><dd>{user.email}</dd><dt>Name</dt><dd>{user.display_name || "—"}</dd><dt>Email status</dt><dd>{user.email_verified_at ? `Verified ${when(user.email_verified_at)}` : "Not verified"}</dd><dt>Role</dt><dd>{user.role}</dd></dl>
          <p className="muted small">To change your password, sign out and use “Forgot password”.</p></div>
        <div className="panel"><h2>Contact support</h2>
          <JsonForm endpoint="/api/support" submit="Send message" resetOnSuccess fields={[{ name: "subject", label: "Subject" }, { name: "message", label: "How can we help?", type: "textarea" }]} />
          {msgs.length > 0 && <><h3>Your recent messages</h3><ul className="small">{msgs.map((m) => <li key={m.id}>{m.subject} — {m.status} ({when(m.created_at)})</li>)}</ul></>}</div>
      </div>
    </DashShell>
  );
}
