import { query } from "./db";
import { PROVIDERS, providerConfigured } from "./market";
import { STRATEGY_META, ALL_TIMEFRAMES } from "./strategies/registry";
import { listStrategies, type Entitlement } from "./entitlements";
import type { BuilderProps } from "../components/BotBuilder";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export async function getBuilderProps(ent: Entitlement, mode: "wizard" | "analyze"): Promise<BuilderProps> {
  const [strats, inst] = await Promise.all([
    listStrategies(),
    query<{ symbol: string; provider: string; market_type: string; min_plan_code: string; min_rank: number }>(
      "SELECT i.symbol, i.provider, i.market_type, i.min_plan_code, p.rank AS min_rank FROM instruments i JOIN plans p ON p.code = i.min_plan_code WHERE i.enabled ORDER BY i.market_type, i.symbol")
  ]);
  return {
    mode,
    providers: Object.entries(PROVIDERS).map(([id, v]) => ({ id, label: v.label, configured: providerConfigured(id), markets: v.markets, notes: v.notes })),
    instruments: inst.map((i) => ({ symbol: i.symbol, provider: i.provider, market: i.market_type, locked: i.min_rank > ent.rank, needPlan: cap(i.min_plan_code) })),
    timeframes: ALL_TIMEFRAMES.map((t) => ({ value: t, allowed: !!ent.limits?.timeframes.includes(t) })),
    strategies: strats.filter((s) => STRATEGY_META[s.slug]).map((s) => ({
      slug: s.slug, name: s.name, description: s.description, instructions: STRATEGY_META[s.slug].instructions, minPlan: cap(s.min_plan_code),
      locked: s.min_rank > ent.rank, enabled: s.enabled, options: STRATEGY_META[s.slug].options
    })),
    maxInstruments: ent.limits?.max_instruments_per_bot ?? 1,
    minScan: ent.limits?.min_scan_minutes ?? 60
  };
}
