import assert from "node:assert/strict";
import { installPgShim, sqlExec } from "./pgshim";
import { query } from "../lib/db";
import { rankStrategies, MIN_TRADES } from "../lib/strategies/auto";
import { analyseOne, type BotRow } from "../lib/analysis";
import type { Candle } from "../lib/strategies/types";

installPgShim();
function mk(seed: number) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let rnd = mk(7);
function series(n: number, drift: number, vol: number): Candle[] {
  const end = Math.floor(Date.now() / 3_600_000) * 3_600_000 - 2 * 3_600_000; // newest candle closed 1h ago
  const out: Candle[] = []; let p = 100;
  for (let i = 0; i < n; i++) { const o = p, c = p + drift + (rnd() - 0.5) * vol * 2; out.push({ t: end - (n - 1 - i) * 3_600_000, o, c, h: Math.max(o, c) + rnd() * vol * 0.6, l: Math.min(o, c) - rnd() * vol * 0.6, v: 1000 }); p = c; }
  return out;
}
let passed = 0;
const t = async (n: string, f: () => Promise<void>) => { await f(); passed++; console.log("ok  -", n); };
const risk = { rewardRisk: 2, stopBufferAtr: 0.2, minScore: 60 };
const ALL = ["trend_following", "breakout_retest", "ma_confluence", "rsi_confirmation", "liquidity_sweep", "fair_value_gap", "bos_choch", "order_block", "supply_demand", "smc_ict"];

(async () => {
  sqlExec("TRUNCATE app_users, jobs RESTART IDENTITY CASCADE");

  await t("ranking is deterministic, explains every strategy, and only qualified ones can be chosen", async () => {
    const c = series(1000, 0.04, 0.8);
    const a = rankStrategies(c, ALL, risk), b = rankStrategies(c, ALL, risk);
    assert.deepEqual(a, b); assert.equal(a.ranking.length, 10);
    for (const r of a.ranking) { assert.ok(r.reason.length > 0); if (r.eligible) { assert.ok(r.trades >= MIN_TRADES && (r.avgR ?? 0) > 0 && (r.testAvgR ?? 0) > 0); } else assert.equal(r.score, 0); }
    if (a.chosen) assert.ok(a.ranking.find((r) => r.slug === a.chosen)!.eligible);
    console.log(`      chosen=${a.chosen}; qualified=${a.ranking.filter((r) => r.eligible).map((r) => r.slug).join(",") || "none"}`);
  });

  await t("pure noise rarely qualifies anything (guards against picking luck)", async () => {
    let chosen = 0; const runs = 24;
    for (let k = 0; k < runs; k++) { rnd = mk(5000 + k); if (rankStrategies(series(1000, 0, 0.8), ALL, risk).chosen) chosen++; }
    console.log(`      noise charts where something qualified: ${chosen}/${runs}`);
    assert.ok(chosen / runs <= 0.2, "false-positive rate on random data must stay low");
    rnd = mk(7);
  });

  await t("unknown strategies are ignored; empty list → nothing chosen", async () => {
    assert.equal(rankStrategies(series(500, 0, 1), [], risk).chosen, null);
    assert.equal(rankStrategies(series(500, 0, 1), ["nope"], risk).ranking.length, 0);
  });

  await t("bot in auto mode: evaluates on real-format candles, stores evidence, records an analysis, re-uses it for a week", async () => {
    const candles = series(1000, 0.04, 0.8);
    let calls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      calls++; assert.ok(String(url).startsWith("https://api.binance.com/api/v3/klines"), "uses the configured provider");
      const rows = candles.map((c) => [c.t, String(c.o), String(c.h), String(c.l), String(c.c), String(c.v), c.t + 3599999]);
      return { ok: true, status: 200, json: async () => rows };
    }) as unknown as typeof fetch;
    try {
      const u = sqlExec("INSERT INTO app_users (email,password_hash,email_verified_at) VALUES ('a@example.com','x',NOW()) RETURNING id").split("\n")[0];
      sqlExec(`INSERT INTO subscriptions (user_id,plan_code,status,source,current_period_end) VALUES ('${u}','pro','active','admin_grant',NOW()+INTERVAL '30 days')`);
      const b = sqlExec(`INSERT INTO bot_profiles (user_id,name,provider,market_type,instruments,timeframes,strategy_slug,status,notify_email) VALUES ('${u}','Auto','binance','crypto','{BTCUSDT}','{1h}','auto','running',false) RETURNING id`).split("\n")[0];
      const load = async () => (await query<BotRow>("SELECT * FROM bot_profiles WHERE id = $1", [b]))[0];
      const o1 = await analyseOne(await load(), "BTCUSDT", "1h");
      assert.ok(["setup", "no_setup"].includes(o1), `outcome ${o1}`);
      const bot = await load(); const entry = bot.auto_map!["BTCUSDT|1h"];
      assert.ok(entry && entry.ranking.length >= 1 && entry.evaluatedAt, "evidence stored");
      const ranked = entry.ranking as { slug: string }[];
      assert.ok(!ranked.some((r) => r.slug === "auto"), "auto never evaluates itself");
      const row = (await query<{ strategy_slug: string; outcome: string; result: { notes?: string[] } }>("SELECT strategy_slug, outcome, result FROM analyses WHERE bot_id=$1", [b]))[0];
      if (entry.strategy) assert.equal(row.strategy_slug, entry.strategy); else { assert.equal(row.outcome, "no_setup"); assert.match(row.result.notes![0], /Auto-select: no strategy passed/); }
      const before = calls; await analyseOne(await load(), "BTCUSDT", "1h");
      assert.equal(calls - before, 1, "second scan fetches candles once (no re-evaluation within 7 days)");
      // plan restriction: Scout may only evaluate Scout-level strategies
      sqlExec(`UPDATE subscriptions SET plan_code='scout' WHERE user_id='${u}'`); sqlExec(`UPDATE bot_profiles SET auto_map='{}' WHERE id='${b}'`);
      await analyseOne(await load(), "BTCUSDT", "1h");
      const slugs = ((await load()).auto_map!["BTCUSDT|1h"].ranking as { slug: string }[]).map((r) => r.slug).sort();
      assert.deepEqual(slugs, ["breakout_retest", "ma_confluence", "trend_following"], "only strategies included in the plan are considered");
    } finally { globalThis.fetch = realFetch; }
  });

  console.log(`\n${passed} auto-select tests passed`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
