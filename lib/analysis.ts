import { query, queryOne } from "./db";
import { fetchCandles, DataError } from "./market";
import { runStrategy } from "./strategies/engine";
import { validateRisk, validateSettings } from "./strategies/registry";
import { rankStrategies } from "./strategies/auto";
import { sha256 } from "./auth";
import { explainAnalysis } from "./groq";
import type { StrategyResult } from "./strategies/types";
import { getEntitlement } from "./entitlements";
import { fmt } from "./strategies/detectors";
import { enqueue } from "./queue";
import { notifyUser } from "./notify";
import { telegramAlert, telegramChart, formatAlert } from "./telegram";
import { newsFor } from "./news";
import type { Candle } from "./strategies/types";

export type BotRow = {
  id: string; user_id: string; name: string; provider: string; instruments: string[]; timeframes: string[];
  strategy_slug: string; settings: Record<string, string | number>; risk: Record<string, unknown>; scan_minutes: number; status: string;
  execution_mode?: string; notify_email?: boolean; auto_map?: Record<string, { strategy: string | null; evaluatedAt: string; ranking: unknown[] }>;
};

export type AnalysisOutcome = "setup" | "no_setup" | "data_error" | "stale_data";

/** Analyses one instrument/timeframe for one bot and stores the result. Never invents data. */
export async function analyseOne(bot: BotRow, symbol: string, timeframe: string): Promise<AnalysisOutcome> {
  const inst = await queryOne<{ provider_symbol: string }>("SELECT provider_symbol FROM instruments WHERE provider = $1 AND symbol = $2", [bot.provider, symbol]);
  let outcome: AnalysisOutcome, result: Record<string, unknown>, fingerprint: string | null = null, dataTs: string | null = null;
  let strategySlug = bot.strategy_slug;
  let chartCandles: Candle[] = [];
  try {
    if (!inst) throw new DataError("Instrument no longer exists");
    const md = await fetchCandles(bot.provider, inst.provider_symbol, timeframe, 400);
    chartCandles = md.candles;
    dataTs = md.lastClosedAt ? new Date(md.lastClosedAt).toISOString() : null;
    if (md.stale) {
      outcome = "stale_data";
      result = { notes: ["The latest closed candle is old (market closed or feed delayed), so no analysis was made."], dataTimestamp: dataTs };
    } else {
      let settings: Record<string, string | number> = bot.settings;
      let res: StrategyResult;
      if (bot.strategy_slug === "auto") {
        const key = `${symbol}|${timeframe}`;
        const known = bot.auto_map?.[key];
        const fresh = known && Date.now() - Date.parse(known.evaluatedAt) < 7 * 86400_000;
        let chosen = known?.strategy ?? null;
        if (!fresh) {
          // (Re)evaluate: backtest every strategy the owner's plan allows on 1000 real candles.
          const ent = await getEntitlement(bot.user_id);
          const allowed = await query<{ slug: string }>("SELECT s.slug FROM strategies s JOIN plans p ON p.code = s.min_plan_code WHERE s.enabled AND s.slug <> 'auto' AND p.rank <= $1 ORDER BY s.sort_order", [ent.rank]);
          const hist = await fetchCandles(bot.provider, inst.provider_symbol, timeframe, 1000);
          const ranked = rankStrategies(hist.candles, allowed.map((a) => a.slug), validateRisk(bot.risk));
          chosen = ranked.chosen;
          const entry = { strategy: chosen, evaluatedAt: new Date().toISOString(), candles: hist.candles.length, ranking: ranked.ranking };
          await query("UPDATE bot_profiles SET auto_map = jsonb_set(auto_map, ARRAY[$2]::text[], $3::jsonb) WHERE id = $1::uuid RETURNING id", [bot.id, key, JSON.stringify(entry)]);
        }
        if (!chosen) {
          res = { outcome: "no_setup", notes: ["Auto-select: no strategy passed the historical tests (enough trades, positive average result, and profitable on recent unseen data) for this instrument and timeframe, so the bot stays silent here. This is by design."] };
        } else {
          strategySlug = chosen; settings = validateSettings(chosen, {});
          res = runStrategy(chosen, md.candles, settings, validateRisk(bot.risk));
        }
      } else {
        res = runStrategy(bot.strategy_slug, md.candles, validateSettings(bot.strategy_slug, settings), validateRisk(bot.risk));
      }
      if (res.outcome === "setup") {
        outcome = "setup";
        const s = res.setup;
        const facts = { symbol, timeframe, strategy: strategySlug, direction: s.direction, entryZone: [fmt(s.entryLow), fmt(s.entryHigh)], zoneType: s.zoneType, stop: fmt(s.stop), targets: s.targets.map(fmt), score: s.score, reasons: s.reasons, invalidation: s.invalidation };
        const explanation = await explainAnalysis(facts);
        result = { setup: s, explanation, explanationSource: explanation ? "groq (AI wording only; numbers come from the rules engine)" : "rules engine", dataTimestamp: dataTs };
        // same setup (same direction + zone + last candle's trend) is stored only once per bot
        fingerprint = sha256([symbol, timeframe, strategySlug, s.direction, s.entryLow.toFixed(4), s.entryHigh.toFixed(4)].join("|")).slice(0, 32);
      } else {
        outcome = "no_setup";
        result = { notes: res.notes, dataTimestamp: dataTs };
      }
    }
  } catch (e) {
    outcome = "data_error";
    result = { notes: [e instanceof DataError || e instanceof Error ? e.message : "Unexpected error"] };
  }
  const saved = await query<{ id: string }>(
    `INSERT INTO analyses (bot_id, user_id, symbol, timeframe, strategy_slug, outcome, result, fingerprint, data_timestamp)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
     ON CONFLICT (bot_id, fingerprint) WHERE outcome = 'setup' DO NOTHING RETURNING id::text`,
    [bot.id, bot.user_id, symbol, timeframe, strategySlug, outcome, JSON.stringify(result), fingerprint, dataTs]
  );
  // A brand-new setup (not a duplicate) may trigger execution and an email update.
  if (outcome === "setup" && saved[0]) {
    const s = (result as { setup?: { direction: string; score: number; entryLow: number; entryHigh: number; stop: number; targets: number[] } }).setup;
    if (bot.execution_mode === "auto") await enqueue("execute_setup", { analysisId: saved[0].id }, { dedupeKey: `exec:${saved[0].id}`, priority: 100, maxAttempts: 1 });
    if (s) {
      const full = (result as { setup: Parameters<typeof formatAlert>[2] }).setup;
      await telegramAlert(bot.user_id, `${formatAlert(symbol, timeframe, full)}\n\n${(await newsFor(symbol)).text}`);
      await telegramChart(bot.user_id, symbol, chartCandles, full);
    }
    if (bot.notify_email !== false && s) await notifyUser(bot.user_id, `Trade Pilot Bot: new ${s.direction} setup on ${symbol} ${timeframe}`, `Bot “${bot.name}” found a ${s.direction} setup (${strategySlug}) on ${symbol} ${timeframe}.\nScore: ${s.score}/100\nEntry: ${fmt(s.entryLow)} – ${fmt(s.entryHigh)}\nStop: ${fmt(s.stop)}\nTargets: ${s.targets.map(fmt).join(" / ")}\n\nThis is a rules-based observation, not a guarantee.`);
  }
  return outcome;
}

/** Full scan of one bot. Re-checks the owner's plan first: an expired plan pauses the bot. */
export async function scanBot(botId: string): Promise<{ scanned: number; setups: number; paused?: string }> {
  const bot = await queryOne<BotRow>("SELECT * FROM bot_profiles WHERE id = $1", [botId]);
  if (!bot || bot.status !== "running") return { scanned: 0, setups: 0 };
  const ent = await getEntitlement(bot.user_id);
  const user = await queryOne<{ disabled: boolean }>("SELECT disabled FROM app_users WHERE id = $1", [bot.user_id]);
  const strat = await queryOne<{ enabled: boolean; min_rank: number }>(
    "SELECT s.enabled, p.rank AS min_rank FROM strategies s JOIN plans p ON p.code = s.min_plan_code WHERE s.slug = $1", [bot.strategy_slug]);
  let reason: string | null = null;
  if (user?.disabled) reason = "Account disabled";
  else if (!ent.limits) reason = "No active subscription";
  else if (!strat?.enabled && ent.source !== "admin_role") reason = "Strategy disabled by admin";
  else if ((strat?.min_rank ?? 99) > ent.rank) reason = "Strategy not included in current plan";
  else if (bot.scan_minutes < ent.limits.min_scan_minutes) reason = "Scan interval below plan limit";
  if (reason) {
    await query("UPDATE bot_profiles SET status = 'paused', status_reason = $2, next_scan_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING id", [botId, reason]);
    return { scanned: 0, setups: 0, paused: reason };
  }
  let scanned = 0, setups = 0;
  for (const symbol of bot.instruments) for (const tf of bot.timeframes) {
    const o = await analyseOne(bot, symbol, tf);
    scanned++; if (o === "setup") setups++;
  }
  await query(
    "UPDATE bot_profiles SET last_scan_at = NOW(), next_scan_at = NOW() + ($2 * INTERVAL '1 minute'), updated_at = NOW() WHERE id = $1 AND status = 'running' RETURNING id",
    [botId, bot.scan_minutes]
  );
  return { scanned, setups };
}
