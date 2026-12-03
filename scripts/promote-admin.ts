/**
 * Promote (or demote) an existing account. Run where DATABASE_URL is set:
 *   npx tsx scripts/promote-admin.ts brother@example.com            -> admin
 *   npx tsx scripts/promote-admin.ts brother@example.com user       -> back to normal user
 * The person registers normally first (own password). No password is ever stored in code.
 */
import { query } from "../lib/db";

async function main() {
  const [email, role = "admin"] = process.argv.slice(2);
  if (!email || !["admin", "user"].includes(role)) { console.error("Usage: promote-admin.ts <email> [admin|user]"); process.exit(1); }
  const rows = await query<{ id: string }>(
    "UPDATE app_users SET role = $2, email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE lower(email) = lower($1) RETURNING id", [email, role]);
  if (!rows.length) { console.error("No account with that email. Ask them to register first."); process.exit(1); }
  await query("INSERT INTO audit_logs (action, target_type, target_id, metadata) VALUES ('role.changed','user',$1,$2::jsonb) RETURNING id", [rows[0].id, JSON.stringify({ role, via: "script" })]);
  console.log(`${email} is now: ${role}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
