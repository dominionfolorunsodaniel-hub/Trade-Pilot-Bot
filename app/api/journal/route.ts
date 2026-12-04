import { route } from "../../../lib/http";
import { query } from "../../../lib/db";
import { str, oneOf, intRange } from "../../../lib/validate";

export const runtime = "nodejs";

export const POST = route({ auth: "user", limit: { name: "journal", max: 60, seconds: 3600 } }, async ({ user, body }) => {
  if (body.deleteId !== undefined) {
    await query("DELETE FROM journal_entries WHERE id=$1 AND user_id=$2 RETURNING id", [intRange(body.deleteId, "Entry", 1, Number.MAX_SAFE_INTEGER), user!.id]);
    return { message: "Deleted." };
  }
  await query("INSERT INTO journal_entries (user_id, note, mood) VALUES ($1,$2,$3) RETURNING id", [user!.id, str(body.note, "Note", 3, 2000), oneOf(body.mood, ["calm", "unsure", "rushed", "chasing losses"] as const, "Mood")]);
  return { message: "Saved." };
});
