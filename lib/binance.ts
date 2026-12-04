import { createHmac } from "node:crypto";

/**
 * Minimal Binance Spot client. It implements ONLY: permission check, balances, price, symbol rules,
 * open orders (read), market buy, OCO sell (take-profit + stop-loss), cancel, and read order. There is deliberately NO
 * withdrawal, transfer or margin/futures function anywhere in this codebase.
 */
export type Env = "live" | "testnet";
export type Fetcher = typeof fetch;
const BASE: Record<Env, string> = { live: "https://api.binance.com", testnet: "https://testnet.binance.vision" };

export class BinanceError extends Error {}

export function sign(query: string, secret: string): string {
  return createHmac("sha256", secret).update(query).digest("hex");
}

export class Binance {
  constructor(private apiKey: string, private secret: string, private env: Env = "live", private f: Fetcher = fetch, private now: () => number = Date.now) {}

  private async req<T>(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, string | number> = {}, signed = true): Promise<T> {
    const p = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
    if (signed) { p.set("timestamp", String(this.now())); p.set("recvWindow", "10000"); p.set("signature", sign(p.toString(), this.secret)); }
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await this.f(`${BASE[this.env]}${path}?${p.toString()}`, { method, headers: { "X-MBX-APIKEY": this.apiKey }, signal: ctl.signal, cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { code?: number; msg?: string };
      if (!res.ok) throw new BinanceError(`Binance ${res.status}${json.code ? ` (${json.code})` : ""}: ${json.msg ?? "request failed"}`);
      return json as T;
    } catch (e) {
      if (e instanceof BinanceError) throw e;
      throw new BinanceError("Could not reach Binance");
    } finally { clearTimeout(t); }
  }

  apiRestrictions() {
    return this.req<{ ipRestrict: boolean; enableReading: boolean; enableWithdrawals: boolean; enableInternalTransfer: boolean; enableSpotAndMarginTrading: boolean; permitsUniversalTransfer?: boolean; enableMargin?: boolean; enableFutures?: boolean }>("GET", "/sapi/v1/account/apiRestrictions");
  }
  account() { return this.req<{ canTrade: boolean; balances: { asset: string; free: string; locked: string }[] }>("GET", "/api/v3/account"); }
  async price(symbol: string): Promise<number> { return Number((await this.req<{ price: string }>("GET", "/api/v3/ticker/price", { symbol }, false)).price); }
  exchangeInfo(symbol: string) { return this.req<{ symbols: { symbol: string; status: string; filters: Record<string, string>[] }[] }>("GET", "/api/v3/exchangeInfo", { symbol }, false); }
  marketBuyQuote(symbol: string, quoteOrderQty: string, clientId: string) {
    return this.req<{ orderId: number; status: string; executedQty: string; cummulativeQuoteQty: string; fills?: { price: string; qty: string; commission: string; commissionAsset: string }[] }>(
      "POST", "/api/v3/order", { symbol, side: "BUY", type: "MARKET", quoteOrderQty, newClientOrderId: clientId, newOrderRespType: "FULL" });
  }
  marketSell(symbol: string, quantity: string) {
    return this.req<{ orderId: number; status: string }>("POST", "/api/v3/order", { symbol, side: "SELL", type: "MARKET", quantity });
  }
  ocoSell(p: { symbol: string; quantity: string; takeProfit: string; stopTrigger: string; stopLimit: string }) {
    return this.req<{ orderListId: number }>("POST", "/api/v3/orderList/oco", {
      symbol: p.symbol, side: "SELL", quantity: p.quantity,
      aboveType: "LIMIT_MAKER", abovePrice: p.takeProfit,
      belowType: "STOP_LOSS_LIMIT", belowStopPrice: p.stopTrigger, belowPrice: p.stopLimit, belowTimeInForce: "GTC"
    });
  }
  openOrders() { return this.req<{ orderId: number; symbol: string; side: string; type: string; price: string; stopPrice: string; origQty: string }[]>("GET", "/api/v3/openOrders"); }
  orderList(orderListId: number) { return this.req<{ listOrderStatus: string; listStatusType: string }>("GET", "/api/v3/orderList", { orderListId }); }
}

export type Restrictions = Awaited<ReturnType<Binance["apiRestrictions"]>>;

/** Customer keys must be able to trade but must NOT be able to move money out. */
export function checkRestrictions(r: Restrictions): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (r.enableWithdrawals) problems.push("Withdrawals are enabled on this API key. Edit the key on Binance and turn OFF “Enable Withdrawals”.");
  if (r.enableInternalTransfer) problems.push("Internal transfers are enabled. Turn OFF “Enable Internal Transfer”.");
  if (r.permitsUniversalTransfer) problems.push("Universal transfer is enabled. Turn OFF “Permits Universal Transfer”.");
  if (r.enableFutures) problems.push("Futures is enabled. This bot only needs Spot trading; turn OFF Futures.");
  if (r.enableMargin) problems.push("Margin is enabled. This bot only needs Spot trading; turn OFF Margin.");
  if (!r.enableReading) problems.push("Reading is not enabled. Turn ON “Enable Reading”.");
  if (!r.enableSpotAndMarginTrading) problems.push("Spot trading is not enabled. Turn ON “Enable Spot & Margin Trading” (the bot only uses Spot).");
  return { ok: problems.length === 0, problems };
}

// ---------- order maths (pure, unit-tested) ----------
export type SymbolRules = { stepSize: number; tickSize: number; minQty: number; minNotional: number; status: string };

export function parseRules(info: { symbols: { status: string; filters: Record<string, string>[] }[] }): SymbolRules {
  const s = info.symbols[0];
  if (!s) throw new BinanceError("Symbol not found on Binance");
  const f = (t: string) => s.filters.find((x) => x.filterType === t) ?? {};
  const notional = f("NOTIONAL").minNotional ?? f("MIN_NOTIONAL").minNotional ?? "0";
  return { stepSize: Number(f("LOT_SIZE").stepSize ?? 0), tickSize: Number(f("PRICE_FILTER").tickSize ?? 0), minQty: Number(f("LOT_SIZE").minQty ?? 0), minNotional: Number(notional), status: s.status };
}

export const floorTo = (v: number, step: number) => (step > 0 ? Math.floor(v / step + 1e-9) * step : v);
export const decimals = (step: number) => { const s = step.toString(); return s.includes("e-") ? Number(s.split("e-")[1]) : (s.split(".")[1]?.length ?? 0); };
export const fmtStep = (v: number, step: number) => floorTo(v, step).toFixed(decimals(step));

/**
 * Risk-based position size. risk = equity * riskPct; quantity = risk / (entry - stop).
 * Spend is capped at maxFraction of free quote balance (spot has no leverage, so we can never spend more than we hold).
 */
export function positionQuote(p: { equityQuote: number; freeQuote: number; riskPct: number; entry: number; stop: number; maxFraction?: number }): number {
  const dist = p.entry - p.stop;
  if (!(dist > 0) || p.entry <= 0) return 0;
  const riskAmount = (p.equityQuote * p.riskPct) / 100;
  const wanted = (riskAmount / dist) * p.entry;
  return Math.max(0, Math.min(wanted, p.freeQuote * (p.maxFraction ?? 0.25)));
}
