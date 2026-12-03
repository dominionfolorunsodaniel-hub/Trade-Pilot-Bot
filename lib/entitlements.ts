import { query, queryOne } from "./db";
import { STRATEGY_META, validateRisk, validateSettings, ALL_TIMEFRAMES } from "./strategies/registry";

export type PlanLimits = {
  max_bots: number; max_instruments_per_bot: number; max_backtests_per_day: number;
  min_scan_minutes: number; priority: number; timeframes: string[]; auto_trade?: boolean;
};

export type Entitlement = {
  planCode: string | null; planName: string | null; rank: number; limits: PlanLimits | null;
  status: "none" | "active" | "past_due" | "cancelled"; periodEnd: string | null; cancelAtPeriodEnd: boolean; source: string | null;
};

const NONE: Entitlement = { planCode: null, planName: null, rank: 0, limits: null, status: "none", periodEnd: null, cancelAtPeriodEnd: false, source: null };

/** The ONLY source of truth for what a user may do. Computed from the database on every request. */
export async function getEntitlement(userId: string): Promise<Entitlement> {
  // Admins have unlimited access to every feature; they are never blocked by plan limits.
  const who = await queryOne<{ role: string }>("SELECT role FROM app_users WHERE id = $1", [userId]);
  if (who?.role === "admin") {
    return {
      planCode: "admin", planName: "Admin (unlimited)", rank: 99, status: "active", periodEnd: "2099-12-31T00:00:00Z", cancelAtPeriodEnd: false, source: "admin_role",
      limits: { max_bots: 1000, max_instruments_per_bot: 50, max_backtests_per_day: 100000, min_scan_minutes: 5, priority: 99, timeframes: [...ALL_TIMEFRAMES], auto_trade: true }
    };
  }
  const row = await queryOne<{ plan_code: string; name: string; rank: number; limits: PlanLimits; status: string; current_period_end: string; cancel_at_period_end: boolean; source: string }>(
    `SELECT s.plan_code, p.name, p.rank, p.limits, s.status, s.current_period_end, s.cancel_at_period_end, s.source
       FROM subscriptions s JOIN plans p ON p.code = s.plan_code
      WHERE s.user_id = $1 AND s.status IN ('active','past_due','cancelled') AND s.current_period_end > NOW()`,
    [userId]
  );
  if (!row) return NONE;
  return {
    planCode: row.plan_code, planName: row.name, rank: row.rank, limits: row.limits,
    status: row.status as Entitlement["status"], periodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end, source: row.source
  };
}

export class EntitlementError extends Error {
  status = 403;
}

export type StrategyRow = { slug: string; name: string; description: string; min_plan_code: string; enabled: boolean; min_rank: number; sort_order: number };

export async function listStrategies(): Promise<StrategyRow[]> {
  return query<StrategyRow>(
    `SELECT s.slug, s.name, s.description, s.min_plan_code, s.enabled, p.rank AS min_rank, s.sort_order
       FROM strategies s JOIN plans p ON p.code = s.min_plan_code ORDER BY s.sort_order`
  );
}

export type BotInput = {
  name: string; provider: string; instruments: string[]; timeframes: string[]; strategy: string;
  settings: unknown; risk: unknown; scanMinutes: number;
  executionMode?: string; connectionId?: string | null; riskPerTradePct?: number; maxOpenTrades?: number; notifyEmail?: boolean;
};

export type CleanBot = {
  name: string; provider: string; marketType: string; instruments: string[]; timeframes: string[];
  strategy: string; settings: Record<string, string | number>; risk: ReturnType<typeof validateRisk>; scanMinutes: number;
  executionMode: "alerts" | "auto"; connectionId: string | null; riskPerTradePct: number; maxOpenTrades: number; notifyEmail: boolean;
};

/**
 * Server-side validation of a bot profile against the registry, the instrument table and the user's plan.
 * Throws EntitlementError (403) for plan problems, Error (400-style message) for bad input.
 */
export async function validateBot(userId: string, input: BotInput, ent: Entitlement, existingBotId?: string, opts: { skipBotCount?: boolean } = {}): Promise<CleanBot> {
  if (!ent.limits) throw new EntitlementError("You need an active subscription to configure a bot.");
  const lim = ent.limits;
  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 60) throw new Error("Bot name must be 2-60 characters");

  const strat = (await listStrategies()).find((s) => s.slug === input.strategy);
  if (!strat || (!STRATEGY_META[strat.slug] && strat.slug !== "auto")) throw new Error("Unknown strategy");
  if (!strat.enabled && ent.source !== "admin_role") throw new EntitlementError("This strategy is currently disabled.");
  if (strat.min_rank > ent.rank) throw new EntitlementError(`${strat.name} requires the ${strat.min_plan_code[0].toUpperCase() + strat.min_plan_code.slice(1)} plan or higher.`);

  if (!Array.isArray(input.instruments) || input.instruments.length < 1) throw new Error("Choose at least one instrument");
  if (input.instruments.length > lim.max_instruments_per_bot) throw new EntitlementError(`Your plan allows ${lim.max_instruments_per_bot} instruments per bot.`);
  const rows = await query<{ symbol: string; market_type: string; min_rank: number; enabled: boolean }>(
    `SELECT i.symbol, i.market_type, p.rank AS min_rank, i.enabled
       FROM instruments i JOIN plans p ON p.code = i.min_plan_code
      WHERE i.provider = $1 AND i.symbol = ANY($2::text[])`,
    [input.provider, input.instruments]
  );
  const instruments: string[] = [];
  for (const sym of new Set(input.instruments)) {
    const r = rows.find((x) => x.symbol === sym);
    if (!r || !r.enabled) throw new Error(`${sym} is not available from this data provider`);
    if (r.min_rank > ent.rank) throw new EntitlementError(`${sym} is not included in your plan.`);
    instruments.push(sym);
  }
  const markets = new Set(rows.map((r) => r.market_type));
  if (markets.size !== 1) throw new Error("Choose instruments from one market type per bot");

  if (!Array.isArray(input.timeframes) || input.timeframes.length < 1 || input.timeframes.length > 3) throw new Error("Choose 1-3 timeframes");
  for (const tf of input.timeframes) {
    if (!(ALL_TIMEFRAMES as readonly string[]).includes(tf)) throw new Error(`Unsupported timeframe ${tf}`);
    if (!lim.timeframes.includes(tf)) throw new EntitlementError(`Timeframe ${tf} is not included in your plan.`);
  }
  const scan = Number(input.scanMinutes);
  if (!Number.isInteger(scan) || scan < 5 || scan > 1440) throw new Error("Scan interval must be 5-1440 minutes");
  if (scan < lim.min_scan_minutes) throw new EntitlementError(`Your plan scans at most every ${lim.min_scan_minutes} minutes.`);

  const count = opts.skipBotCount ? null : await queryOne<{ n: string }>(
    "SELECT COUNT(*)::text AS n FROM bot_profiles WHERE user_id = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)", [userId, existingBotId ?? null]);
  if (count && Number(count.n) >= lim.max_bots) throw new EntitlementError(`Your plan allows ${lim.max_bots} bot profile(s).`);

  let settings, risk;
  try { settings = strat.slug === "auto" ? {} : validateSettings(strat.slug, input.settings); risk = validateRisk(input.risk); }
  catch (e) { throw new Error(e instanceof Error ? e.message : "Invalid settings"); }

  // ---- execution mode (default: alerts only) ----
  const mode = input.executionMode === "auto" ? "auto" : "alerts";
  let connectionId: string | null = null;
  const riskPct = input.riskPerTradePct === undefined ? 0.5 : Number(input.riskPerTradePct);
  const maxOpen = input.maxOpenTrades === undefined ? 1 : Number(input.maxOpenTrades);
  if (!(riskPct >= 0.1 && riskPct <= 2)) throw new Error("Risk per trade must be between 0.1% and 2%");
  if (!Number.isInteger(maxOpen) || maxOpen < 1 || maxOpen > 5) throw new Error("Max open trades must be 1-5");
  if (mode === "auto") {
    if (!lim.auto_trade) throw new EntitlementError("Auto-execution is not included in your plan.");
    if (input.provider !== "binance") throw new Error("Auto-execution currently supports Binance only.");
    if (!instruments.every((x) => x.endsWith("USDT"))) throw new Error("Auto-execution trades USDT spot pairs only.");
    if (!input.connectionId) throw new Error("Choose a connected Binance account for auto-execution.");
    const c = await queryOne("SELECT id FROM broker_connections WHERE id = $1::uuid AND user_id = $2", [input.connectionId, userId]);
    if (!c) throw new Error("Broker connection not found.");
    connectionId = input.connectionId;
  }
  return { name, provider: input.provider, marketType: [...markets][0], instruments, timeframes: [...new Set(input.timeframes)], strategy: strat.slug, settings, risk, scanMinutes: scan,
    executionMode: mode, connectionId, riskPerTradePct: riskPct, maxOpenTrades: maxOpen, notifyEmail: input.notifyEmail !== false };
}

export async function backtestsToday(userId: string): Promise<number> {
  const r = await queryOne<{ n: string }>("SELECT COUNT(*)::text AS n FROM backtests WHERE user_id = $1 AND created_at > NOW() - INTERVAL '24 hours'", [userId]);
  return Number(r?.n ?? 0);
}

export function toBotInput(b: Record<string, unknown>): BotInput {
  return { name: b.name as string, provider: b.provider as string, instruments: b.instruments as string[], timeframes: b.timeframes as string[], strategy: b.strategy as string, settings: b.settings, risk: b.risk, scanMinutes: Number(b.scanMinutes),
    executionMode: b.executionMode as string | undefined, connectionId: (b.connectionId as string | undefined) || null, riskPerTradePct: b.riskPerTradePct === undefined ? undefined : Number(b.riskPerTradePct), maxOpenTrades: b.maxOpenTrades === undefined ? undefined : Number(b.maxOpenTrades), notifyEmail: b.notifyEmail as boolean | undefined };
}
