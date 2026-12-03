import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { getEntitlement, validateBot, toBotInput } from "../../../lib/entitlements";
import { providerConfigured } from "../../../lib/market";
import { audit } from "../../../lib/audit";

export const runtime = "nodejs";

export const GET = route({ auth: "user" }, async ({ user }) => ({
  bots: await query("SELECT id, name, provider, market_type, instruments, timeframes, strategy_slug, status, status_reason, scan_minutes, last_scan_at, execution_mode FROM bot_profiles WHERE user_id = $1 ORDER BY created_at DESC", [user!.id])
}));

export const POST = route({ auth: "user", verified: true, limit: { name: "bot-create", max: 30, seconds: 3600 } }, async ({ user, body, ip }) => {
  const ent = await getEntitlement(user!.id);
  const bot = await validateBot(user!.id, toBotInput(body), ent);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO bot_profiles (user_id, name, provider, market_type, instruments, timeframes, strategy_slug, settings, risk, scan_minutes, execution_mode, connection_id, risk_per_trade_pct, max_open_trades, notify_email)
     VALUES ($1,$2,$3,$4,$5::text[],$6::text[],$7,$8::jsonb,$9::jsonb,$10,$11,$12::uuid,$13,$14,$15) RETURNING id`,
    [user!.id, bot.name, bot.provider, bot.marketType, bot.instruments, bot.timeframes, bot.strategy, JSON.stringify(bot.settings), JSON.stringify(bot.risk), bot.scanMinutes, bot.executionMode, bot.connectionId, bot.riskPerTradePct, bot.maxOpenTrades, bot.notifyEmail]
  );
  await audit(user!.id, "bot.created", "bot", row!.id, { strategy: bot.strategy }, ip);
  return { id: row!.id, dataProviderReady: providerConfigured(bot.provider) };
});
