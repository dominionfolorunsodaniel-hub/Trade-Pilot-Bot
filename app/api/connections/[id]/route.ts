import { route } from "../../../../lib/http";
import { query } from "../../../../lib/db";
import { audit } from "../../../../lib/audit";
import { HttpError } from "../../../../lib/auth";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Removes the stored (encrypted) credentials and switches any bot that used them back to alerts-only. */
export const DELETE = route({ auth: "user" }, async ({ user, params, ip }) => {
  if (!UUID.test(params.id)) throw new HttpError(404, "Not found");
  await query("UPDATE bot_profiles SET execution_mode='alerts', connection_id=NULL, status='stopped', next_scan_at=NULL WHERE connection_id=$1::uuid AND user_id=$2 RETURNING id", [params.id, user!.id]);
  const gone = await query("DELETE FROM broker_connections WHERE id=$1::uuid AND user_id=$2 RETURNING id", [params.id, user!.id]);
  if (!gone.length) throw new HttpError(404, "Not found");
  await audit(user!.id, "connection.removed", "connection", params.id, {}, ip);
  return {};
});
