import { route } from "../../../../lib/http";
import { query, queryOne } from "../../../../lib/db";
import { getEntitlement, validateBot, toBotInput } from "../../../../lib/entitlements";
import { providerConfigured } from "../../../../lib/market";
import { HttpError } from "../../../../lib/auth";
import { audit } from "../../../../lib/audit";
import { oneOf } from "../../../../lib/validate";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownBot(id: string, userId: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Bot not found");
  const bot = await queryOne<{ id: string; provider: string; status: string }>("SELECT id, provider, status FROM bot_profiles WHERE id = $1 AND user_id = $2", [id, userId]);
  if (!bot) throw new HttpError(404, "Bot not found");
  return bot;
}

/** Edit settings (bot is stopped first so the new rules apply cleanly). */
export const PATCH = route({ auth: "user", verified: true }, async ({ user, body, params, ip }) => {
  const bot = await ownBot(params.id, user!.id);
  const clean = await validateBot(user!.id, toBotInput(body), await getEntitlement(user!.id), bot.id);
  await query(
    `UPDATE bot_profiles SET name=$3, provider=$4, market_type=$5, instruments=$6::text[], timeframes=$7::text[], strategy_slug=$8, settings=$9::jsonb, risk=$10::jsonb,
            scan_minutes=$11, execution_mode=$12, connection_id=$13::uuid, risk_per_trade_pct=$14, max_open_trades=$15, notify_email=$16, status='stopped', status_reason=NULL, next_scan_at=NULL, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id`,
    [bot.id, user!.id, clean.name, clean.provider, clean.marketType, clean.instruments, clean.timeframes, clean.strategy, JSON.stringify(clean.settings), JSON.stringify(clean.risk), clean.scanMinutes, clean.executionMode, clean.connectionId, clean.riskPerTradePct, clean.maxOpenTrades, clean.notifyEmail]
  );
  await audit(user!.id, "bot.updated", "bot", bot.id, {}, ip);
  return {};
});

export const DELETE = route({ auth: "user" }, async ({ user, params, ip }) => {
  const bot = await ownBot(params.id, user!.id);
  await query("DELETE FROM bot_profiles WHERE id = $1 AND user_id = $2 RETURNING id", [bot.id, user!.id]);
  await audit(user!.id, "bot.deleted", "bot", bot.id, {}, ip);
  return {};
});

/** Start / pause / stop. Starting re-validates the profile against the CURRENT plan. */
export const POST = route({ auth: "user", verified: true }, async ({ user, body, params, ip }) => {
  const bot = await ownBot(params.id, user!.id);
  const action = oneOf(body.action, ["start", "pause", "stop"] as const, "Action");
  if (action === "start") {
    const m = await queryOne<{ value: string }>("SELECT value FROM app_config WHERE key = 'maintenance_mode'");
    if (m?.value === "on") throw new HttpError(503, "The platform is in maintenance mode. Please try again later.");
    const full = await queryOne<{ name: string; provider: string; instruments: string[]; timeframes: string[]; strategy_slug: string; settings: unknown; risk: unknown; scan_minutes: number; execution_mode: string; connection_id: string | null; risk_per_trade_pct: string; max_open_trades: number }>(
      "SELECT name, provider, instruments, timeframes, strategy_slug, settings, risk, scan_minutes, execution_mode, connection_id::text, risk_per_trade_pct::text, max_open_trades FROM bot_profiles WHERE id = $1", [bot.id]);
    await validateBot(user!.id, { name: full!.name, provider: full!.provider, instruments: full!.instruments, timeframes: full!.timeframes, strategy: full!.strategy_slug, settings: full!.settings, risk: full!.risk, scanMinutes: full!.scan_minutes, executionMode: full!.execution_mode, connectionId: full!.connection_id, riskPerTradePct: Number(full!.risk_per_trade_pct), maxOpenTrades: full!.max_open_trades }, await getEntitlement(user!.id), bot.id);
    if (!providerConfigured(bot.provider)) throw new HttpError(503, "The market-data provider for this bot is not configured on the server yet.");
    await query("UPDATE bot_profiles SET status='running', status_reason=NULL, next_scan_at=NOW(), updated_at=NOW() WHERE id=$1 RETURNING id", [bot.id]);
  } else {
    await query("UPDATE bot_profiles SET status=$2, next_scan_at=NULL, status_reason=NULL, updated_at=NOW() WHERE id=$1 RETURNING id", [bot.id, action === "pause" ? "paused" : "stopped"]);
  }
  await audit(user!.id, `bot.${action}`, "bot", bot.id, {}, ip);
  return {};
});
