import { query } from "./db";

/** Best-effort audit trail. Never put secrets or passwords in `metadata`. */
export async function audit(
  actorUserId: string | null,
  action: string,
  targetType?: string,
  targetId?: string,
  metadata: Record<string, unknown> = {},
  ip?: string | null
): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, metadata, ip)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
      [actorUserId, action, targetType ?? null, targetId ?? null, JSON.stringify(metadata), ip ?? null]
    );
  } catch (e) {
    console.error("audit write failed", e instanceof Error ? e.message : e);
  }
}
