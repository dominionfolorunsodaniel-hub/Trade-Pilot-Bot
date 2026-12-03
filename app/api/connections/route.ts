import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { getEntitlement, EntitlementError } from "../../../lib/entitlements";
import { Binance, BinanceError, checkRestrictions, type Env } from "../../../lib/binance";
import { encryptSecret } from "../../../lib/vault";
import { HttpError } from "../../../lib/auth";
import { audit } from "../../../lib/audit";
import { oneOf, str } from "../../../lib/validate";

export const runtime = "nodejs";

/** Never returns secrets: only a label and the last 4 characters of the key. */
export const GET = route({ auth: "user" }, async ({ user }) => ({
  connections: await query("SELECT id, broker, environment, label, key_hint, verified_at FROM broker_connections WHERE user_id = $1 ORDER BY created_at DESC", [user!.id])
}));

/**
 * Connect a Binance account. The key is checked with Binance first and REJECTED (not stored) if it can
 * withdraw or transfer funds. Stored encrypted (AES-256-GCM); the secret can never be read back.
 */
export const POST = route({ auth: "user", verified: true, limit: { name: "connect", max: 10, seconds: 3600 } }, async ({ user, body, ip }) => {
  const ent = await getEntitlement(user!.id);
  if (!ent.limits?.auto_trade) throw new EntitlementError("Broker connections are included from the Pilot plan upward.");
  const label = str(body.label, "Label", 2, 40);
  const environment = oneOf(body.environment ?? "live", ["live", "testnet"] as const, "Environment") as Env;
  const apiKey = str(body.apiKey, "API key", 16, 128), apiSecret = str(body.apiSecret, "API secret", 16, 128);
  if (!/^[A-Za-z0-9]+$/.test(apiKey) || !/^[A-Za-z0-9]+$/.test(apiSecret)) throw new HttpError(400, "That does not look like a Binance API key/secret.");
  const count = await queryOne<{ n: string }>("SELECT COUNT(*)::text n FROM broker_connections WHERE user_id = $1", [user!.id]);
  if (Number(count?.n) >= 3) throw new HttpError(400, "You can connect up to 3 accounts. Remove one first.");

  const c = new Binance(apiKey, apiSecret, environment);
  let permissions: Record<string, unknown> = { environment };
  try {
    const acct = await c.account();
    if (!acct.canTrade) throw new HttpError(400, "This API key cannot trade. Enable Spot trading on the key.");
    if (environment === "live") {
      const r = await c.apiRestrictions();
      const chk = checkRestrictions(r);
      if (!chk.ok) throw new HttpError(400, `Key rejected for your safety: ${chk.problems.join(" ")}`);
      permissions = { reading: r.enableReading, spotTrading: r.enableSpotAndMarginTrading, withdrawals: false, ipRestricted: r.ipRestrict };
    }
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e instanceof BinanceError) throw new HttpError(400, `Binance rejected the key: ${e.message}`);
    throw e;
  }
  const row = await queryOne<{ id: string }>(
    "INSERT INTO broker_connections (user_id, broker, environment, label, api_key_enc, api_secret_enc, key_hint, permissions) VALUES ($1,'binance',$2,$3,$4,$5,$6,$7::jsonb) RETURNING id",
    [user!.id, environment, label, encryptSecret(apiKey), encryptSecret(apiSecret), apiKey.slice(-4), JSON.stringify(permissions)]);
  await audit(user!.id, "connection.added", "connection", row!.id, { environment }, ip);
  return { id: row!.id, message: "Connected. Withdrawals are disabled on this key, so the bot cannot move your money out." };
});
