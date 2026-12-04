import { DashShell } from "../../../components/DashShell";
import { JsonForm, ActionButton } from "../../../components/Form";
import { pageUser, when } from "../../../lib/pageAuth";
import { query } from "../../../lib/db";
import { lossStatus } from "../../../lib/limits";

export const dynamic = "force-dynamic";
export const metadata = { title: "Journal" };

export default async function Journal() {
  const user = await pageUser();
  const loss = await lossStatus(user.id);
  const notes = await query<{ id: string; note: string; mood: string; created_at: string }>("SELECT id::text, note, mood, created_at FROM journal_entries WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50", [user.id]);
  const week = notes.filter((n) => Date.now() - new Date(n.created_at).getTime() < 7 * 86400_000);
  return (
    <DashShell user={user} active="/dashboard/journal" title="Journal and daily limit">
      {loss.reached && <div className="banner">Daily loss limit reached ({loss.today}/{loss.max}). Stop for today.</div>}
      <div className="grid2">
        <div className="panel"><h2>New note</h2><JsonForm endpoint="/api/journal" submit="Save note" resetOnSuccess fields={[{ name: "mood", label: "How did you feel?", type: "select", defaultValue: "calm", options: ["calm", "unsure", "rushed", "chasing losses"].map((v) => ({ value: v, label: v })) }, { name: "note", label: "What happened and what did you learn?", type: "textarea" }]} /></div>
        <div className="panel"><h2>Daily loss limit</h2><p>Losing practice trades today: {loss.today} of {loss.max}. This is a warning for your practice trades; it does not control your broker.</p><JsonForm endpoint="/api/limits" submit="Save limit" fields={[{ name: "max", label: "Stop after this many losses (suggested: 3)", type: "number", defaultValue: loss.max }]} />
          <h3>This week</h3><p>{week.length} notes; {week.filter((n) => n.mood === "rushed" || n.mood === "chasing losses").length} while rushed or chasing losses.</p></div>
      </div>
      {notes.map((n) => <div className="panel mt" key={n.id}><p className="muted small">{when(n.created_at)} · {n.mood}</p><p style={{ whiteSpace: "pre-wrap" }}>{n.note}</p><ActionButton endpoint="/api/journal" body={{ deleteId: Number(n.id) }} label="Delete" danger confirm="Delete this note?" /></div>)}
    </DashShell>
  );
}
