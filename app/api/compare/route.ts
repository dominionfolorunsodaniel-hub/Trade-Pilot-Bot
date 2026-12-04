import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { getEntitlement, EntitlementError } from "../../../lib/entitlements";
import { fetchCandles } from "../../../lib/market";
import { backtest } from "../../../lib/strategies/backtest";
import { STRATEGY_META, validateRisk, validateSettings } from "../../../lib/strategies/registry";
import { summarise } from "../../../lib/paper";
import { str, oneOf } from "../../../lib/validate";
import { HttpError } from "../../../lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = route({ auth: "user", verified: true, limit: { name: "compare", max: 6, seconds: 3600 } }, async ({ user, body }) => {
  const ent = await getEntitlement(user!.id);
  if (!ent.limits) throw new EntitlementError("You need an active subscription to compare strategies.");
  const tf = oneOf(body.timeframe, ent.limits.timeframes as string[], "Timeframe");
  const symbol = str(body.symbol, "Market", 3, 20).toUpperCase();
  const inst = await queryOne<{ provider: string; provider_symbol: string }>("SELECT i.provider, i.provider_symbol FROM instruments i JOIN plans p ON p.code=i.min_plan_code WHERE i.enabled AND upper(i.symbol)=$1 AND p.rank <= $2 LIMIT 1", [symbol, ent.rank]);
  if (!inst) throw new HttpError(400, "That market is not available on your plan.");
  const slugs = await query<{ slug: string; name: string }>("SELECT s.slug, s.name FROM strategies s JOIN plans p ON p.code=s.min_plan_code WHERE s.enabled AND p.rank <= $1 ORDER BY s.sort_order", [ent.rank]);
  const md = await fetchCandles(inst.provider, inst.provider_symbol, tf, 1000);
  const rows = slugs.filter((s) => STRATEGY_META[s.slug]).map((s) => {
    const b = backtest(s.slug, md.candles, validateSettings(s.slug, {}), validateRisk({}), 200, true);
    return { name: s.name, ...summarise((b.allTrades ?? []).map((t) => t.r), 0.1) };
  }).sort((a, b) => b.totalR - a.totalR);
  const best = rows.find((r) => r.enough && r.totalR > 0 && r.maxDrawdownR < r.totalR * 2);
  return { rows, suggestion: best ? `Suggested option to practise on paper: ${best.name}.` : "Suggested option: none. No strategy had enough trades with a positive result after costs." };
});
