import { query, queryOne } from "./db";
import { Binance, checkRestrictions, fmtStep, floorTo, parseRules, positionQuote, type Env } from "./binance";
import { decryptSecret } from "./vault";
import { getEntitlement } from "./entitlements";
import { audit } from "./audit";
import { notifyUser } from "./notify";
import { env } from "./config";
import type { Setup } from "./strategies/types";

type Conn = { id: string; environment: Env; api_key_enc: string; api_secret_enc: string };
export type ClientFactory = (c: Conn) => Binance;
export const defaultClient: ClientFactory = (c) => new Binance(decryptSecret(c.api_key_enc), decryptSecret(c.api_secret_enc), c.environment);

const MAX_ORDERS_PER_DAY = 5;

/** Master switch. Nothing is ever traded unless the server owner sets AUTO_TRADING_ENABLED=true. */
export const autoTradingEnabled = () => env("AUTO_TRADING_ENABLED") === "true";

/**
 * Turns ONE stored setup into a spot trade: market buy + OCO (take-profit / stop-loss).
 * Spot only, long only, no leverage, no withdrawals/transfers (the client has no such functions).
 * Idempotent: orders.analysis_id is unique, so a setup can never be executed twice.
 */
export async function executeSetup(analysisId: string, makeClient: ClientFactory = defaultClient): Promise<string> {
  const a = await queryOne<{ id: string; bot_id: string; user_id: string; symbol: string; result: { setup?: Setup }; age: number }>(
    "SELECT id::text, bot_id::text, user_id::text, symbol, result, EXTRACT(EPOCH FROM (NOW() - created_at))::float AS age FROM analyses WHERE id = $1::bigint AND outcome = 'setup'", [analysisId]);
  if (!a?.result.setup) return "no such setup";
  const claim = await query("INSERT INTO orders (user_id, bot_id, analysis_id, symbol, status, note) VALUES ($1,$2,$3::bigint,$4,'skipped','claimed') ON CONFLICT (analysis_id) DO NOTHING RETURNING id::text", [a.user_id, a.bot_id, a.id, a.symbol]);
  if (claim.length === 0) return "already processed";
  const orderId = String(claim[0].id);
  const finish = async (status: "skipped" | "failed" | "open", note: string, extra: Record<string, unknown> = {}) => {
    await query(
      `UPDATE orders SET status=$2, note=$3, quantity=$4, entry_price=$5, stop_price=$6, target_price=$7, quote_spent=$8, exchange_order_ids=$9::jsonb, connection_id=$10::uuid, updated_at=NOW() WHERE id=$1::bigint RETURNING id`,
      [orderId, status, note.slice(0, 400), extra.qty ?? null, extra.entry ?? null, extra.stop ?? null, extra.target ?? null, extra.quote ?? null, JSON.stringify(extra.ids ?? {}), extra.connectionId ?? null]);
    await audit(a.user_id, `order.${status}`, "order", orderId, { symbol: a.symbol, note: note.slice(0, 200) });
    return note;
  };

  try {
    const setup = a.result.setup;
    if (!autoTradingEnabled()) return finish("skipped", "Auto-trading is switched off on the server");
    const bot = await queryOne<{ id: string; execution_mode: string; status: string; connection_id: string | null; provider: string; risk_per_trade_pct: string; max_open_trades: number; name: string; notify_email: boolean }>(
      "SELECT id::text, execution_mode, status, connection_id::text, provider, risk_per_trade_pct::text, max_open_trades, name, notify_email FROM bot_profiles WHERE id = $1::uuid", [a.bot_id]);
    if (!bot || bot.execution_mode !== "auto" || bot.status !== "running") return finish("skipped", "Bot is not running in auto mode");
    if (bot.provider !== "binance" || !bot.connection_id) return finish("skipped", "Bot has no Binance connection");
    if (setup.direction !== "long") return finish("skipped", "Short setups are not traded on spot (alert only)");
    if (!a.symbol.endsWith("USDT")) return finish("skipped", "Only USDT pairs are traded");
    if (a.age > 20 * 60) return finish("skipped", "Setup is older than 20 minutes");
    const ent = await getEntitlement(a.user_id);
    if (!ent.limits || !ent.limits.auto_trade) return finish("skipped", "Your plan does not include auto-execution");
    const conn = await queryOne<Conn>("SELECT id::text, environment, api_key_enc, api_secret_enc FROM broker_connections WHERE id = $1::uuid AND user_id = $2::uuid", [bot.connection_id, a.user_id]);
    if (!conn) return finish("skipped", "Broker connection was removed");
    const open = await queryOne<{ n: string }>("SELECT COUNT(*)::text n FROM orders WHERE bot_id = $1::uuid AND status = 'open'", [bot.id]);
    if (Number(open?.n) >= bot.max_open_trades) return finish("skipped", "Maximum open trades reached", { connectionId: conn.id });
    const day = await queryOne<{ n: string }>("SELECT COUNT(*)::text n FROM orders WHERE user_id = $1::uuid AND status IN ('open','closed','failed') AND created_at > NOW() - INTERVAL '24 hours'", [a.user_id]);
    if (Number(day?.n) >= MAX_ORDERS_PER_DAY) return finish("skipped", "Daily order limit reached", { connectionId: conn.id });

    const c = makeClient(conn);
    // Re-verify on every trade: if the customer enabled withdrawals later, we stop and pause the bot.
    const chk = checkRestrictions(await c.apiRestrictions());
    if (!chk.ok) {
      await query("UPDATE bot_profiles SET status='paused', status_reason='API key permissions changed — reconnect with withdrawals disabled', next_scan_at=NULL WHERE id=$1::uuid RETURNING id", [bot.id]);
      return finish("failed", `API key no longer safe: ${chk.problems[0]}`, { connectionId: conn.id });
    }
    const [rules, price, acct] = await Promise.all([c.exchangeInfo(a.symbol).then(parseRules), c.price(a.symbol), c.account()]);
    if (rules.status !== "TRADING") return finish("skipped", "Symbol is not currently trading", { connectionId: conn.id });
    if (!(price > setup.stop && price <= setup.entryHigh * 1.003)) return finish("skipped", "Price is no longer inside the setup's entry area", { connectionId: conn.id });
    const free = Number(acct.balances.find((b) => b.asset === "USDT")?.free ?? 0);
    const quote = positionQuote({ equityQuote: free, freeQuote: free, riskPct: Number(bot.risk_per_trade_pct), entry: price, stop: setup.stop });
    if (quote < rules.minNotional * 1.05 || quote < 5) return finish("skipped", `Position would be too small (${quote.toFixed(2)} USDT; minimum ${rules.minNotional})`, { connectionId: conn.id });

    const base = a.symbol.replace(/USDT$/, "");
    const buy = await c.marketBuyQuote(a.symbol, quote.toFixed(2), `tp${orderId}`);
    const executed = Number(buy.executedQty);
    const spent = Number(buy.cummulativeQuoteQty);
    if (!(executed > 0)) return finish("failed", `Buy did not fill (status ${buy.status})`, { connectionId: conn.id });
    const fee = (buy.fills ?? []).filter((f) => f.commissionAsset === base).reduce((s, f) => s + Number(f.commission), 0);
    const qty = fmtStep(executed - fee, rules.stepSize);
    const entry = spent / executed;
    const tp = fmtStep(setup.targets[0], rules.tickSize), stopTrig = fmtStep(setup.stop, rules.tickSize), stopLim = fmtStep(setup.stop * 0.998, rules.tickSize);
    const ids: Record<string, unknown> = { buyOrderId: buy.orderId };
    try {
      if (!(Number(tp) > entry && Number(stopTrig) < entry && Number(qty) >= rules.minQty)) throw new Error("levels invalid after fill");
      const oco = await c.ocoSell({ symbol: a.symbol, quantity: qty, takeProfit: tp, stopTrigger: stopTrig, stopLimit: stopLim });
      ids.ocoListId = oco.orderListId;
    } catch (e) {
      // Never leave an unprotected position: sell it back immediately.
      let flat = "flattened";
      try { await c.marketSell(a.symbol, qty); } catch { flat = "FLATTEN FAILED — check your Binance account now"; }
      await notifyUser(a.user_id, `Trade Pilot Bot: ${a.symbol} protection order failed`, `The bot bought ${a.symbol} but could not place the stop-loss/take-profit (${e instanceof Error ? e.message : "error"}). Position ${flat}.`);
      return finish("failed", `Stop/target order failed; ${flat}`, { connectionId: conn.id, qty: Number(qty), entry, quote: spent, ids });
    }
    await finish("open", "Entry filled; take-profit and stop-loss placed", { connectionId: conn.id, qty: Number(qty), entry, stop: Number(stopTrig), target: Number(tp), quote: spent, ids });
    if (bot.notify_email) await notifyUser(a.user_id, `Trade Pilot Bot opened a ${a.symbol} trade`, `Bot “${bot.name}” bought ${qty} ${base} at about ${entry.toFixed(4)} (spent ${spent.toFixed(2)} USDT).\nStop-loss: ${stopTrig}\nTake-profit: ${tp}\nFunds stay in your Binance account; the bot cannot withdraw.`);
    return "opened";
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    await finish("failed", `Error: ${msg}`);
    return `failed: ${msg}`;
  }
}

/** Marks open orders as closed once Binance reports the OCO finished, and tells the owner. */
export async function syncOpenOrders(makeClient: ClientFactory = defaultClient): Promise<number> {
  const rows = await query<{ id: string; user_id: string; symbol: string; connection_id: string; ids: { ocoListId?: number } }>(
    "SELECT id::text, user_id::text, symbol, connection_id::text, exchange_order_ids AS ids FROM orders WHERE status = 'open' AND connection_id IS NOT NULL LIMIT 50");
  let closed = 0;
  for (const o of rows) {
    try {
      if (!o.ids.ocoListId) continue;
      const conn = await queryOne<Conn>("SELECT id::text, environment, api_key_enc, api_secret_enc FROM broker_connections WHERE id = $1::uuid", [o.connection_id]);
      if (!conn) continue;
      const l = await makeClient(conn).orderList(o.ids.ocoListId);
      if (l.listOrderStatus === "ALL_DONE") {
        await query("UPDATE orders SET status='closed', note='Take-profit or stop-loss executed on Binance', updated_at=NOW() WHERE id=$1::bigint RETURNING id", [o.id]);
        await notifyUser(o.user_id, `Trade Pilot Bot: ${o.symbol} trade closed`, `Your ${o.symbol} trade has closed (its take-profit or stop-loss was triggered). Check your Binance account for the result.`);
        closed++;
      }
    } catch { /* try again next sync */ }
  }
  return closed;
}
void floorTo;
