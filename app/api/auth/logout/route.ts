import { route } from "../../../../lib/http";
import { destroySession, SESSION_COOKIE } from "../../../../lib/auth";
import { cookies } from "next/headers";

export const runtime = "nodejs";

export const POST = route({}, async () => {
  const store = await cookies();
  const t = store.get(SESSION_COOKIE)?.value;
  if (t) await destroySession(t);
  store.delete(SESSION_COOKIE);
  return {};
});
