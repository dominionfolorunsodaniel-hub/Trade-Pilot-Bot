import { route } from "../../../lib/http";
import { getEntitlement } from "../../../lib/entitlements";

export const runtime = "nodejs";

export const GET = route({ auth: "user" }, async ({ user }) => ({ user: { email: user!.email, name: user!.display_name, role: user!.role, verified: !!user!.email_verified_at }, entitlement: await getEntitlement(user!.id) }));
