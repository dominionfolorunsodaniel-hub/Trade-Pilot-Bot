import type { Candle } from "./strategies/types";
import { timeframeMs } from "./strategies/registry";
import { env } from "./config";

export class DataError extends Error {}

export type MarketData = { candles: Candle[]; stale: boolean; lastClosedAt: number | null; provider: string };

/** A provider = a source of real candles. Add more brokers/data sources by adding an entry here. */
export const PROVIDERS: Record<string, { label: string; markets: string[]; keyEnv?: string; notes: string }> = {
  twelvedata: { label: "Twelve Data", markets: ["forex", "metals", "crypto", "indices"], keyEnv: "TWELVEDATA_API_KEY", notes: "Needs TWELVEDATA_API_KEY. Which symbols are available depends on the Twelve Data plan." },
  binance: { label: "Binance (public market data)", markets: ["crypto"], notes: "Public candles only, no key and no account access. May be unavailable from some server regions." }
};

export function providerConfigured(provider: string): boolean {
  const p = PROVIDERS[provider];
  if (!p) return false;
  return !p.keyEnv || !!env(p.keyEnv);
}

// ----- parsing (pure; unit-tested) -----
export function parseTwelveData(json: unknown): Candle[] {
  const j = json as { status?: string; message?: string; values?: Record<string, string>[] };
  if (j?.status === "error" || !Array.isArray(j?.values)) throw new DataError(`Data provider error: ${j?.message ?? "unexpected response"}`);
  return j.values.map((v) => {
    const iso = v.datetime.length <= 10 ? `${v.datetime}T00:00:00Z` : `${v.datetime.replace(" ", "T")}Z`;
    return { t: Date.parse(iso), o: Number(v.open), h: Number(v.high), l: Number(v.low), c: Number(v.close), v: Number(v.volume ?? 0) || 0 };
  });
}

export function parseBinance(json: unknown): Candle[] {
  if (!Array.isArray(json)) throw new DataError("Data provider error: unexpected response");
  return (json as (string | number)[][]).map((k) => ({ t: Number(k[0]), o: Number(k[1]), h: Number(k[2]), l: Number(k[3]), c: Number(k[4]), v: Number(k[5]) }));
}

/** Validates, sorts, de-duplicates and removes the still-forming candle. */
export function cleanCandles(raw: Candle[], timeframe: string, now = Date.now()): { candles: Candle[]; stale: boolean } {
  const tf = timeframeMs(timeframe);
  const ok = raw.filter((c) =>
    [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite) && c.o > 0 && c.h > 0 && c.l > 0 && c.c > 0 &&
    c.h >= Math.max(c.o, c.c, c.l) - 1e-12 && c.l <= Math.min(c.o, c.c, c.h) + 1e-12);
  if (raw.length === 0 || ok.length < raw.length * 0.9) throw new DataError("Provider returned too many invalid candles");
  const byTime = new Map<number, Candle>();
  for (const c of ok) byTime.set(c.t, c);
  let candles = [...byTime.values()].sort((a, b) => a.t - b.t);
  candles = candles.filter((c) => c.t + tf <= now); // drop forming candle
  if (candles.length === 0) throw new DataError("No closed candles available");
  const stale = candles[candles.length - 1].t + 6 * tf < now; // e.g. market closed / feed lagging
  return { candles, stale };
}

// ----- throttling (providers have per-minute limits) -----
const nextSlot: Record<string, number> = {};
async function throttle(provider: string) {
  const rpm = Number(env("MARKET_REQUESTS_PER_MINUTE") ?? (provider === "twelvedata" ? 8 : 60));
  const gap = Math.ceil(60000 / Math.max(1, rpm));
  const now = Date.now();
  const at = Math.max(now, nextSlot[provider] ?? 0);
  nextSlot[provider] = at + gap;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(url, { headers, signal: ctl.signal, cache: "no-store" });
    if (res.status === 429) throw new DataError("Data provider rate limit reached. Try again shortly.");
    if (!res.ok && res.status !== 400) throw new DataError(`Data provider returned HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    if (e instanceof DataError) throw e;
    throw new DataError("Could not reach the data provider");
  } finally {
    clearTimeout(timer);
  }
}

const BINANCE_INTERVAL: Record<string, string> = { "1min": "1m", "5min": "5m", "15min": "15m", "30min": "30m", "1h": "1h", "4h": "4h", "1day": "1d" };

export async function fetchCandles(provider: string, providerSymbol: string, timeframe: string, count = 400): Promise<MarketData> {
  if (!providerConfigured(provider)) throw new DataError(`${PROVIDERS[provider]?.label ?? provider} is not configured on the server`);
  await throttle(provider);
  let raw: Candle[];
  if (provider === "twelvedata") {
    const key = env("TWELVEDATA_API_KEY")!;
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(providerSymbol)}&interval=${timeframe}&outputsize=${Math.min(count, 5000)}&timezone=UTC`;
    raw = parseTwelveData(await getJson(url, { Authorization: `apikey ${key}` }));
  } else if (provider === "binance") {
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(providerSymbol)}&interval=${BINANCE_INTERVAL[timeframe]}&limit=${Math.min(count, 1000)}`;
    raw = parseBinance(await getJson(url));
  } else {
    throw new DataError("Unknown data provider");
  }
  const { candles, stale } = cleanCandles(raw, timeframe);
  return { candles, stale, lastClosedAt: candles[candles.length - 1].t, provider };
}
