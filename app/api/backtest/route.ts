import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { backtestsToday, getEntitlement, validateBot } from "../../../lib/entitlements";
import { fetchCandles, DataError } from "../../../lib/market";
import { backtest } from "../../../lib/strategies/backtest";
import { validateRisk, validateSettings } from "../../../lib/strategies/registry";
import { HttpError } from "../../../lib/auth";
import { EntitlementError } from "../../../lib/entitlements";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = route({ auth: "user", verified: true, limit: { name: "backtest", max: 30, seconds: 3600 } }, async ({ user, body }) => {
  const ent = await getEntitlement(user!.id);
  if (!ent.limits) throw new EntitlementError("You need an active subscription to run backtests.");
  if ((await backtestsToday(user!.id)) >= ent.limits.max_backtests_per_day) throw new EntitlementError(`Daily backtest limit reached (${ent.limits.max_backtests_per_day} on your plan).`);
  const clean = await validateBot(user!.id, {
    name: "Backtest", provider: String(body.provider), instruments: [String(body.symbol)], timeframes: [String(body.timeframe)],
    strategy: String(body.strategy), settings: body.settings, risk: body.risk, scanMinutes: ent.limits.min_scan_minutes
  }, ent, undefined, { skipBotCount: true });
  const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider=$1 AND symbol=$2", [clean.provider, clean.instruments[0]]);
  try {
    const md = await fetchCandles(clean.provider, inst!.provider_symbol, clean.timeframes[0], 1000);
    const result = backtest(clean.strategy, md.candles, validateSettings(clean.strategy, clean.settings), validateRisk(clean.risk));
    await query("INSERT INTO backtests (user_id, symbol, timeframe, strategy_slug, settings, result) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb) RETURNING id",
      [user!.id, clean.instruments[0], clean.timeframes[0], clean.strategy, JSON.stringify({ settings: clean.settings, risk: clean.risk }), JSON.stringify(result)]);
    return { result };
  } catch (e) {
    if (e instanceof DataError) throw new HttpError(502, e.message);
    throw e;
  }
});
