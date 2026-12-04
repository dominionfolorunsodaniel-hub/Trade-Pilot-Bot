import { env } from "./config";

export type Market = "forex" | "metals" | "indices" | "crypto";
export type PairInfo = {
  symbol: string;
  name: string;
  market: Market;
  provider: "twelvedata" | "binance";
  providerSymbol: string;
};

const METALS = new Set(["XAU", "XAG", "XPT", "XPD"]);

// ----- parsers (pure, unit-tested) -----
export function parseTwelveForex(json: unknown): PairInfo[] {
  const rows = (json as { data?: { symbol?: string }[] })?.data;
  if (!Array.isArray(rows)) throw new Error("Unexpected forex list response");
  const out: PairInfo[] = [];
  for (const r of rows) {
    if (!r?.symbol || !r.symbol.includes("/")) continue;
    const base = r.symbol.split("/")[0];
    out.push({ symbol: r.symbol, name: r.symbol, market: METALS.has(base) ? "metals" : "forex", provider: "twelvedata", providerSymbol: r.symbol });
  }
  return out;
}

export function parseTwelveIndices(json: unknown): PairInfo[] {
  const rows = (json as { data?: { symbol?: string; name?: string }[] })?.data;
  if (!Array.isArray(rows)) throw new Error("Unexpected indices list response");
  const seen = new Map<string, PairInfo>();
  for (const r of rows) {
    if (!r?.symbol || seen.has(r.symbol)) continue;
    seen.set(r.symbol, { symbol: r.symbol, name: r.name ?? r.symbol, market: "indices", provider: "twelvedata", providerSymbol: r.symbol });
  }
  return [...seen.values()];
}

export function parseBinanceSymbols(json: unknown): PairInfo[] {
  const rows = (json as { symbols?: { symbol: string; status: string; baseAsset: string; quoteAsset: string; isSpotTradingAllowed?: boolean }[] })?.symbols;
  if (!Array.isArray(rows)) throw new Error("Unexpected Binance exchangeInfo response");
  return rows
    .filter((r) => r.status === "TRADING" && r.quoteAsset === "USDT" && r.isSpotTradingAllowed !== false)
    .map((r) => ({ symbol: `${r.baseAsset}/USDT`, name: `${r.baseAsset}/USDT`, market: "crypto" as const, provider: "binance" as const, providerSymbol: r.symbol }));
}

// ----- matching (pure, unit-tested) -----
const compact = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function searchPairs(pairs: PairInfo[], q: string, market?: Market, limit = 50): PairInfo[] {
  const c = compact(q);
  return pairs
    .filter((p) => (!market || p.market === market) && (!c || compact(p.symbol).includes(c) || p.name.toUpperCase().includes(q.trim().toUpperCase())))
    .slice(0, limit);
}

export type Validation = { ok: true; pair: PairInfo } | { ok: false; message: string; suggestions: string[] };

export function validateSymbol(input: string, pairs: PairInfo[]): Validation {
  const c = compact(input);
  if (!c) return { ok: false, message: "Enter a pair such as EUR/USD or BTC/USDT.", suggestions: [] };
  const hit = pairs.find((p) => compact(p.symbol) === c);
  if (hit) return { ok: true, pair: hit };
  const suggestions = pairs.filter((p) => compact(p.symbol).startsWith(c) || compact(p.symbol).includes(c)).slice(0, 5).map((p) => p.symbol);
  return { ok: false, message: `"${input.trim()}" is not a supported symbol.`, suggestions };
}

// ----- loading with cache -----
async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(url, { headers, signal: ctl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const TTL_MS = 12 * 3600 * 1000;
let cache: { at: number; pairs: PairInfo[] } | null = null;

export async function loadPairs(force = false): Promise<{ pairs: PairInfo[]; errors: string[]; cachedAt: number }> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return { pairs: cache.pairs, errors: [], cachedAt: cache.at };
  const pairs: PairInfo[] = [];
  const errors: string[] = [];

  const key = env("TWELVEDATA_API_KEY");
  if (key) {
    const auth = { Authorization: `apikey ${key}` };
    try { pairs.push(...parseTwelveForex(await getJson("https://api.twelvedata.com/forex_pairs", auth))); }
    catch (e) { errors.push(`Twelve Data forex/metals list: ${(e as Error).message}`); }
    try { pairs.push(...parseTwelveIndices(await getJson("https://api.twelvedata.com/indices", auth))); }
    catch (e) { errors.push(`Twelve Data indices list: ${(e as Error).message}`); }
  } else {
    errors.push("TWELVEDATA_API_KEY is not set, so forex, metals and indices are unavailable.");
  }

  for (const host of ["https://api.binance.com", "https://data-api.binance.vision"]) {
    try { pairs.push(...parseBinanceSymbols(await getJson(`${host}/api/v3/exchangeInfo`))); break; }
    catch (e) { if (host.includes("vision")) errors.push(`Binance crypto list: ${(e as Error).message}`); }
  }

  if (pairs.length > 0) cache = { at: Date.now(), pairs };
  return { pairs, errors, cachedAt: Date.now() };
}
