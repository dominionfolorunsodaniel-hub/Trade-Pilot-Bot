import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { installPgShim, sqlExec } from "./pgshim";
import { query } from "../lib/db";

process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.AUTO_TRADING_ENABLED = "true";

import { encryptSecret, decryptSecret } from "../lib/vault";
import { Binance, sign, checkRestrictions, positionQuote, fmtStep, parseRules } from "../lib/binance";
import { executeSetup, syncOpenOrders } from "../lib/execution";
import { getEntitlement, validateBot } from "../lib/entitlements";

installPgShim();
let passed = 0;
const t = async (n: string, f: () => Promise<void>) => { await f(); passed++; console.log("ok  -", n); };

const GOOD = { ipRestrict: true, enableReading: true, enableWithdrawals: false, enableInternalTransfer: false, enableSpotAndMarginTrading: true, permitsUniversalTransfer: false, enableMargin: false, enableFutures: false };
type Cfg = { restrictions: typeof GOOD; price: number; ocoFails: boolean; calls: { m: string; path: string; q: URLSearchParams }[]; listStatus: string };
function mock(cfg: Cfg): typeof fetch {
  return (async (url: string, init?: { method?: string }) => {
    const u = new URL(url), m = init?.method ?? "GET"; cfg.calls.push({ m, path: u.pathname, q: u.searchParams });
    const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b });
    if (u.pathname === "/sapi/v1/account/apiRestrictions") return ok(cfg.restrictions);
    if (u.pathname === "/api/v3/exchangeInfo") return ok({ symbols: [{ symbol: "BTCUSDT", status: "TRADING", filters: [{ filterType: "LOT_SIZE", stepSize: "0.00001000", minQty: "0.00001000" }, { filterType: "PRICE_FILTER", tickSize: "0.01000000" }, { filterType: "NOTIONAL", minNotional: "5.00000000" }] }] });
    if (u.pathname === "/api/v3/ticker/price") return ok({ price: String(cfg.price) });
    if (u.pathname === "/api/v3/account") return ok({ canTrade: true, balances: [{ asset: "USDT", free: "1000.00", locked: "0" }] });
    if (u.pathname === "/api/v3/order" && m === "POST") {
      if (u.searchParams.get("side") === "BUY") { const q = Number(u.searchParams.get("quoteOrderQty")); const qty = q / cfg.price; return ok({ orderId: 1, status: "FILLED", executedQty: qty.toFixed(8), cummulativeQuoteQty: q.toFixed(2), fills: [{ price: String(cfg.price), qty: qty.toFixed(8), commission: (qty * 0.001).toFixed(8), commissionAsset: "BTC" }] }); }
      return ok({ orderId: 2, status: "FILLED" });
    }
    if (u.pathname === "/api/v3/orderList/oco") { if (cfg.ocoFails) return { ok: false, status: 400, json: async () => ({ code: -1013, msg: "Filter failure" }) }; return ok({ orderListId: 77 }); }
    if (u.pathname === "/api/v3/orderList") return ok({ listOrderStatus: cfg.listStatus, listStatusType: "ALL_DONE" });
    return { ok: false, status: 404, json: async () => ({ msg: "unexpected path " + u.pathname }) };
  }) as unknown as typeof fetch;
}
const mk = (cfg: Cfg) => () => new Binance("KEY", "SECRET", "live", mock(cfg), () => 1700000000000);
const newCfg = (): Cfg => ({ restrictions: { ...GOOD }, price: 50000, ocoFails: false, calls: [], listStatus: "ALL_DONE" });

(async () => {
  sqlExec("TRUNCATE app_users, jobs RESTART IDENTITY CASCADE");

  await t("vault: encrypt/decrypt round trip; ciphertext differs each time; tampering and wrong key fail", async () => {
    const a = encryptSecret("my-secret-123"), b = encryptSecret("my-secret-123");
    assert.notEqual(a, b); assert.ok(!a.includes("my-secret")); assert.equal(decryptSecret(a), "my-secret-123");
    const parts = a.split("."); parts[3] = Buffer.from("tampered").toString("base64url");
    assert.throws(() => decryptSecret(parts.join(".")));
    const old = process.env.CREDENTIAL_ENCRYPTION_KEY; process.env.CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    assert.throws(() => decryptSecret(a)); process.env.CREDENTIAL_ENCRYPTION_KEY = old;
    process.env.CREDENTIAL_ENCRYPTION_KEY = "short"; assert.throws(() => encryptSecret("x")); process.env.CREDENTIAL_ENCRYPTION_KEY = old;
  });

  await t("Binance HMAC signature matches the official documentation example", async () => {
    assert.equal(sign("symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559", "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j"),
      "c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71");
  });

  await t("API key safety check rejects withdrawals / transfers / futures / margin / missing permissions", async () => {
    assert.ok(checkRestrictions(GOOD).ok);
    for (const bad of [{ enableWithdrawals: true }, { enableInternalTransfer: true }, { permitsUniversalTransfer: true }, { enableFutures: true }, { enableMargin: true }, { enableReading: false }, { enableSpotAndMarginTrading: false }]) {
      const r = checkRestrictions({ ...GOOD, ...bad }); assert.ok(!r.ok, JSON.stringify(bad)); assert.ok(r.problems.length >= 1);
    }
  });

  await t("position sizing: risks only the chosen % and never spends more than 25% of free balance", async () => {
    assert.equal(positionQuote({ equityQuote: 1000, freeQuote: 1000, riskPct: 0.5, entry: 100, stop: 98 }), 250); // wanted 250 = (5/2)*100, capped at 250
    const small = positionQuote({ equityQuote: 1000, freeQuote: 1000, riskPct: 0.5, entry: 100, stop: 90 }); assert.equal(small, 50); // 5 risk / 10 dist * 100
    assert.equal(positionQuote({ equityQuote: 1000, freeQuote: 1000, riskPct: 2, entry: 100, stop: 99.9 }), 250);
    assert.equal(positionQuote({ equityQuote: 1000, freeQuote: 1000, riskPct: 1, entry: 100, stop: 101 }), 0);
    assert.equal(fmtStep(0.123456789, 0.00001), "0.12345"); assert.equal(fmtStep(49999.999, 0.01), "49999.99");
    assert.equal(parseRules({ symbols: [{ status: "TRADING", filters: [{ filterType: "NOTIONAL", minNotional: "10" }, { filterType: "LOT_SIZE", stepSize: "0.1", minQty: "0.1" }, { filterType: "PRICE_FILTER", tickSize: "0.01" }] }] }).minNotional, 10);
  });

  // ---- database fixtures ----
  const user = sqlExec("INSERT INTO app_users (email,password_hash,email_verified_at) VALUES ('trader@example.com','x',NOW()) RETURNING id").split("\n")[0];
  const sub = (plan: string) => sqlExec(`INSERT INTO subscriptions (user_id,plan_code,status,source,current_period_end) VALUES ('${user}','${plan}','active','admin_grant',NOW()+INTERVAL '30 days') ON CONFLICT (user_id) DO UPDATE SET plan_code='${plan}', current_period_end=NOW()+INTERVAL '30 days'`);
  sub("pilot");
  const enc = (s: string) => encryptSecret(s);
  const conn = sqlExec(`INSERT INTO broker_connections (user_id,broker,environment,label,api_key_enc,api_secret_enc,key_hint) VALUES ('${user}','binance','live','t','${enc("KEY")}','${enc("SECRET")}','EY') RETURNING id`).split("\n")[0];
  const bot = sqlExec(`INSERT INTO bot_profiles (user_id,name,provider,market_type,instruments,timeframes,strategy_slug,execution_mode,connection_id,status,risk_per_trade_pct) VALUES ('${user}','Auto','binance','crypto','{BTCUSDT}','{1h}','trend_following','auto','${conn}','running',0.5) RETURNING id`).split("\n")[0];
  let n = 0;
  const newSetup = (over: Record<string, unknown> = {}, ageSec = 0) => {
    const setup = { strategy: "trend_following", direction: "long", zoneType: "reference", entryLow: 50000, entryHigh: 50000, stop: 49000, targets: [52000, 53000], rewardRisk: 2, score: 80, factors: [], reasons: [], invalidation: "x", ...over };
    return sqlExec(`INSERT INTO analyses (bot_id,user_id,symbol,timeframe,strategy_slug,outcome,result,fingerprint,created_at) VALUES ('${bot}','${user}','BTCUSDT','1h','trend_following','setup','${JSON.stringify({ setup })}','fp${++n}',NOW()-INTERVAL '${ageSec} seconds') RETURNING id`).split("\n")[0];
  };
  const resetDaily = () => sqlExec("UPDATE orders SET created_at = NOW() - INTERVAL '2 days'");
  const order = async (id: string) => (await query<{ status: string; note: string; quote_spent: string; exchange_order_ids: Record<string, number> }>("SELECT status, note, quote_spent::text, exchange_order_ids FROM orders WHERE analysis_id = $1::bigint", [id]))[0];

  await t("execution: happy path = market buy → OCO with stop & target; funds capped; no withdrawal/transfer endpoint is ever called", async () => {
    const cfg = newCfg(); const id = newSetup();
    assert.equal(await executeSetup(id, mk(cfg)), "opened");
    const o = await order(id); assert.equal(o.status, "open"); assert.equal(o.exchange_order_ids.ocoListId, 77);
    assert.ok(Number(o.quote_spent) <= 250 + 0.01, "spend capped at 25% of 1000 USDT");
    const paths = cfg.calls.map((c) => `${c.m} ${c.path}`);
    assert.ok(paths.indexOf("POST /api/v3/order") < paths.indexOf("POST /api/v3/orderList/oco"));
    assert.ok(paths.every((p) => !/withdraw|capital|transfer|margin|futures/i.test(p)), "only spot trade endpoints used");
    const oco = cfg.calls.find((c) => c.path.endsWith("/oco"))!.q;
    assert.equal(oco.get("side"), "SELL"); assert.equal(oco.get("abovePrice"), "52000.00"); assert.equal(oco.get("belowStopPrice"), "49000.00"); assert.equal(oco.get("belowType"), "STOP_LOSS_LIMIT");
    assert.ok(Number(oco.get("quantity")) < Number(cfg.calls.find((c) => c.path === "/api/v3/order")!.q.get("quoteOrderQty")) / 50000, "sell quantity net of fee");
  });

  await t("execution: the same setup is never traded twice", async () => {
    const cfg = newCfg(); const id = newSetup({}, 0);
    sqlExec(`UPDATE orders SET status='closed' WHERE bot_id='${bot}'`);
    assert.equal(await executeSetup(id, mk(cfg)), "opened");
    assert.equal(await executeSetup(id, mk(cfg)), "already processed");
    assert.equal(cfg.calls.filter((c) => c.path === "/api/v3/order").length, 1);
    sqlExec(`UPDATE orders SET status='closed' WHERE bot_id='${bot}'`);
  });

  await t("execution: refuses shorts, stale setups, price outside zone, too-small positions, max open trades", async () => {
    let cfg = newCfg(); let id = newSetup({ direction: "short", stop: 51000 });
    await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /Short/); assert.equal(cfg.calls.length, 0);
    cfg = newCfg(); id = newSetup({}, 25 * 60); await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /older than 20/);
    cfg = newCfg(); cfg.price = 51000; id = newSetup(); await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /no longer inside/); assert.ok(!cfg.calls.some((c) => c.path === "/api/v3/order"));
    cfg = newCfg(); id = newSetup({ stop: 20000 }); sqlExec(`UPDATE bot_profiles SET risk_per_trade_pct=0.1 WHERE id='${bot}'`); await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /too small/);
    sqlExec(`UPDATE bot_profiles SET risk_per_trade_pct=0.5 WHERE id='${bot}'`);
    sqlExec(`INSERT INTO orders (user_id,bot_id,analysis_id,symbol,status) SELECT '${user}','${bot}',${newSetup()},'BTCUSDT','open'`);
    cfg = newCfg(); id = newSetup(); await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /Maximum open trades/);
    sqlExec(`UPDATE orders SET status='closed' WHERE bot_id='${bot}'`);
  });

  await t("execution: if withdrawals get enabled later → NO trade, bot paused", async () => { resetDaily();
    const cfg = newCfg(); cfg.restrictions = { ...GOOD, enableWithdrawals: true }; const id = newSetup();
    await executeSetup(id, mk(cfg));
    assert.equal((await order(id)).status, "failed"); assert.ok(!cfg.calls.some((c) => c.path === "/api/v3/order"));
    assert.equal(sqlExec(`SELECT status FROM bot_profiles WHERE id='${bot}'`).split("\n")[0], "paused");
    sqlExec(`UPDATE bot_profiles SET status='running' WHERE id='${bot}'`);
  });

  await t("execution: if the stop/target order fails the position is sold back immediately", async () => { resetDaily();
    const cfg = newCfg(); cfg.ocoFails = true; const id = newSetup(); sqlExec(`UPDATE orders SET status='closed' WHERE bot_id='${bot}'`);
    await executeSetup(id, mk(cfg));
    const o = await order(id); assert.equal(o.status, "failed"); assert.match(o.note, /flattened/);
    const sells = cfg.calls.filter((c) => c.path === "/api/v3/order" && c.q.get("side") === "SELL"); assert.equal(sells.length, 1); assert.equal(sells[0].q.get("type"), "MARKET");
  });

  await t("execution: master switch off, and plans without auto_trade, never trade", async () => { resetDaily();
    process.env.AUTO_TRADING_ENABLED = "false"; let cfg = newCfg(); let id = newSetup();
    await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /switched off/); assert.equal(cfg.calls.length, 0);
    process.env.AUTO_TRADING_ENABLED = "true"; sub("scout"); cfg = newCfg(); id = newSetup();
    await executeSetup(id, mk(cfg)); assert.match((await order(id)).note, /plan does not include/); assert.equal(cfg.calls.filter((c) => c.path === "/api/v3/order").length, 0);
    sub("pilot");
  });

  await t("sync: open order whose OCO finished on Binance is marked closed", async () => { resetDaily();
    sqlExec(`UPDATE orders SET status='closed' WHERE bot_id='${bot}'`);
    const id = newSetup(); const cfg = newCfg(); await executeSetup(id, mk(cfg)); assert.equal((await order(id)).status, "open");
    cfg.listStatus = "EXECUTING"; assert.equal(await syncOpenOrders(mk(cfg)), 0);
    cfg.listStatus = "ALL_DONE"; assert.equal(await syncOpenOrders(mk(cfg)), 1); assert.equal((await order(id)).status, "closed");
  });

  await t("ADMIN has unlimited access: every strategy, timeframe, auto-trade, even disabled strategies; normal users do not", async () => {
    sub("scout");
    const input = { name: "Admin bot", provider: "binance", instruments: ["BTCUSDT", "ETHUSDT", "SOLUSDT"], timeframes: ["1min", "5min", "1day"], strategy: "smc_ict", settings: {}, risk: {}, scanMinutes: 5, executionMode: "auto", connectionId: conn };
    await assert.rejects(validateBot(user, input, await getEntitlement(user)));
    sqlExec(`UPDATE app_users SET role='admin' WHERE id='${user}'`);
    const ent = await getEntitlement(user);
    assert.equal(ent.rank, 99); assert.equal(ent.source, "admin_role"); assert.equal(ent.limits!.auto_trade, true);
    const ok = await validateBot(user, input, ent); assert.equal(ok.executionMode, "auto");
    sqlExec("UPDATE strategies SET enabled=FALSE WHERE slug='smc_ict'");
    await validateBot(user, input, ent); // admin may still use a disabled strategy
    sqlExec("UPDATE strategies SET enabled=TRUE WHERE slug='smc_ict'");
    sqlExec(`UPDATE app_users SET role='user' WHERE id='${user}'`);
  });

  console.log(`\n${passed} execution/safety tests passed`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
