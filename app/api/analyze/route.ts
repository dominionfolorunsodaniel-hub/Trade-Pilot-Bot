import { route } from "../../../lib/http";
import { queryOne } from "../../../lib/db";
import { getEntitlement, validateBot } from "../../../lib/entitlements";
import { fetchCandles, DataError } from "../../../lib/market";
import { runStrategy } from "../../../lib/strategies/engine";
import { validateRisk, validateSettings } from "../../../lib/strategies/registry";
import { explainAnalysis } from "../../../lib/groq";
import { fmt } from "../../../lib/strategies/detectors";
import { HttpError } from "../../../lib/auth";

export const runtime = "nodejs";
export const maxDuration = 60;

/** On-demand analysis of one instrument. Same plan checks as a bot; nothing is stored. */
export const POST = route({ auth: "user", verified: true, limit: { name: "analyze", max: 20, seconds: 3600 } }, async ({ user, body }) => {
  const ent = await getEntitlement(user!.id);
  const clean = await validateBot(user!.id, {
    name: "On-demand", provider: String(body.provider), instruments: [String(body.symbol)], timeframes: [String(body.timeframe)],
    strategy: String(body.strategy), settings: body.settings, risk: body.risk, scanMinutes: ent.limits?.min_scan_minutes ?? 60
  }, ent, undefined, { skipBotCount: true });
  const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider=$1 AND symbol=$2", [clean.provider, clean.instruments[0]]);
  try {
    const md = await fetchCandles(clean.provider, inst!.provider_symbol, clean.timeframes[0], 400);
    if (md.stale) return { outcome: "stale_data", notes: ["The latest closed candle is old (market closed or feed delayed), so no analysis was made."] };
    const res = runStrategy(clean.strategy, md.candles, validateSettings(clean.strategy, clean.settings), validateRisk(clean.risk));
    if (res.outcome === "no_setup") return { outcome: "no_setup", notes: res.notes, dataTimestamp: new Date(md.lastClosedAt!).toISOString() };
    const s = res.setup;
    const explanation = await explainAnalysis({ symbol: clean.instruments[0], timeframe: clean.timeframes[0], strategy: clean.strategy, direction: s.direction, entryZone: [fmt(s.entryLow), fmt(s.entryHigh)], zoneType: s.zoneType, stop: fmt(s.stop), targets: s.targets.map(fmt), score: s.score, reasons: s.reasons, invalidation: s.invalidation });
    return { outcome: "setup", setup: s, explanation, dataTimestamp: new Date(md.lastClosedAt!).toISOString() };
  } catch (e) {
    if (e instanceof DataError) throw new HttpError(502, e.message);
    throw e;
  }
});
