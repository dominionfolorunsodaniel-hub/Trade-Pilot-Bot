import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { installPgShim, sqlExec } from "./pgshim";
import { hashPassword, verifyPassword, createSession, userFromToken, destroySession, sameOriginOk } from "../lib/auth";
import { registerUser, verifyEmail, requestPasswordReset, resetPassword, checkLogin } from "../lib/accounts";
import { rateLimit } from "../lib/ratelimit";
import { getEntitlement, validateBot, backtestsToday } from "../lib/entitlements";
import { enqueue, claimJob, completeJob, failJob, recoverStaleJobs, heartbeat, workerHealth, queueStats } from "../lib/queue";
import { verifyWebhookSignature } from "../lib/paystack";
import { handlePaystackEvent } from "../lib/billing";
import { parseBinance, parseTwelveData, cleanCandles } from "../lib/market";
import { password as pwRule, email as emailRule } from "../lib/validate";
import { query } from "../lib/db";

installPgShim();
let passed = 0;
const t = async (name: string, fn: () => Promise<void>) => { await fn(); passed++; console.log("ok  -", name); };

(async () => {
  sqlExec("TRUNCATE app_users, jobs, rate_limits, webhook_events, worker_heartbeats, audit_logs RESTART IDENTITY CASCADE");

  await t("password hashing: salted scrypt, verifies, rejects wrong password", async () => {
    const h1 = await hashPassword("CorrectHorse9"), h2 = await hashPassword("CorrectHorse9");
    assert.notEqual(h1, h2); assert.ok(h1.startsWith("scrypt$") && !h1.includes("CorrectHorse9"));
    assert.ok(await verifyPassword("CorrectHorse9", h1)); assert.ok(!(await verifyPassword("correcthorse9", h1)));
    assert.ok(!(await verifyPassword("x", "garbage")));
  });

  await t("input validation rules", async () => {
    assert.throws(() => pwRule("short1")); assert.throws(() => pwRule("onlyletterslong")); assert.throws(() => emailRule("nope"));
    assert.equal(emailRule(" A@B.co "), "a@b.co");
  });

  let uid = "", token = "";
  const mails: { to: string; text: string }[] = [];
  const mail = async (to: string, _s: string, text: string) => { mails.push({ to, text }); };

  await t("register → verification email → verify once → login → session → logout", async () => {
    const r = await registerUser("tester@example.com", "CorrectHorse9", "Tester", mail);
    uid = r.id; assert.ok(r.emailSent);
    await assert.rejects(registerUser("TESTER@example.com", "CorrectHorse9", "Dup", mail));
    const stored = (await query<{ password_hash: string }>("SELECT password_hash FROM app_users WHERE id = $1", [uid]))[0].password_hash;
    assert.ok(!stored.includes("CorrectHorse9"));
    const vt = mails[0].text.match(/token=([\w-]+)/)![1];
    assert.ok(await verifyEmail(vt)); assert.ok(!(await verifyEmail(vt)), "token is single-use");
    assert.ok(!(await verifyEmail("bogus")));
    assert.equal(await checkLogin("tester@example.com", "wrongpassword1"), null);
    assert.equal(await checkLogin("ghost@example.com", "CorrectHorse9"), null);
    const ok = await checkLogin("Tester@Example.com", "CorrectHorse9"); assert.equal(ok?.id, uid);
    const s = await createSession(uid, "test"); token = s.token;
    const raw = (await query<{ token_hash: string }>("SELECT token_hash FROM sessions"))[0].token_hash;
    assert.notEqual(raw, token, "only the hash of the session token is stored");
    const u = await userFromToken(token); assert.equal(u?.email, "tester@example.com"); assert.equal(u?.role, "user"); assert.ok(u?.email_verified_at);
    assert.equal(await userFromToken("forged"), null);
    await destroySession(token); assert.equal(await userFromToken(token), null);
  });

  await t("disabled users cannot use an existing session", async () => {
    const s = await createSession(uid, null);
    sqlExec(`UPDATE app_users SET disabled = TRUE WHERE id = '${uid}'`);
    assert.equal(await userFromToken(s.token), null);
    sqlExec(`UPDATE app_users SET disabled = FALSE WHERE id = '${uid}'`);
  });

  await t("password reset: single use, expires old sessions, no email enumeration", async () => {
    mails.length = 0;
    await requestPasswordReset("nobody@example.com", mail); assert.equal(mails.length, 0);
    const s = await createSession(uid, null);
    await requestPasswordReset("tester@example.com", mail); assert.equal(mails.length, 1);
    const rt = mails[0].text.match(/token=([\w-]+)/)![1];
    assert.ok(await resetPassword(rt, "NewPassword77")); assert.ok(!(await resetPassword(rt, "Another12345")));
    assert.equal(await userFromToken(s.token), null);
    assert.ok(await checkLogin("tester@example.com", "NewPassword77"));
    assert.equal(await checkLogin("tester@example.com", "CorrectHorse9"), null);
  });

  await t("rate limiter blocks after the limit", async () => {
    const key = `test:${randomUUID()}`; const res: boolean[] = [];
    for (let i = 0; i < 7; i++) res.push(await rateLimit(key, 5, 60));
    assert.deepEqual(res, [true, true, true, true, true, false, false]);
  });

  await t("CSRF origin check", async () => {
    assert.ok(sameOriginOk("https://app.example.com", null, "app.example.com"));
    assert.ok(!sameOriginOk("https://evil.com", null, "app.example.com"));
    assert.ok(!sameOriginOk(null, null, "app.example.com"));
  });

  await t("no subscription → no entitlement and cannot create a bot", async () => {
    const ent = await getEntitlement(uid); assert.equal(ent.status, "none");
    await assert.rejects(validateBot(uid, { name: "x1", provider: "binance", instruments: ["BTCUSDT"], timeframes: ["1h"], strategy: "trend_following", settings: {}, risk: {}, scanMinutes: 60 }, ent), /active subscription/);
  });

  // Payments ---------------------------------------------------------------
  const SECRET = "sk_test_secret";
  const evBody = (ref: string, amount: number, extra: Record<string, unknown> = {}) => JSON.stringify({ event: "charge.success", data: { reference: ref, amount, ...extra } });
  const okVerify = (amount: number, planCode: string, user = uid, currency = "NGN") => async (ref: string) =>
    ({ status: "success", reference: ref, amount, currency, paid_at: new Date().toISOString(), customer: { email: "tester@example.com" }, metadata: { user_id: user, plan_code: planCode } });

  await t("webhook signature: valid accepted, tampered/missing rejected", async () => {
    const body = evBody("r1", 1);
    const sig = createHmac("sha512", SECRET).update(body).digest("hex");
    assert.ok(verifyWebhookSignature(body, sig, SECRET));
    assert.ok(!verifyWebhookSignature(body + " ", sig, SECRET));
    assert.ok(!verifyWebhookSignature(body, null, SECRET));
    assert.ok(!verifyWebhookSignature(body, sig, "other"));
    assert.ok(!verifyWebhookSignature(body, "deadbeef", SECRET));
  });

  await t("payment: wrong amount does NOT unlock a plan", async () => {
    const r = await handlePaystackEvent(evBody("ref-low", 100), okVerify(100, "ultimate"));
    assert.equal(r.handled, false); assert.equal((await getEntitlement(uid)).status, "none");
  });

  await t("payment: provider says failed → not unlocked", async () => {
    const r = await handlePaystackEvent(evBody("ref-fail", 3000000), async (ref) => ({ status: "failed", reference: ref, amount: 3000000, currency: "NGN" }));
    assert.equal(r.handled, false); assert.equal((await getEntitlement(uid)).status, "none");
  });

  await t("payment: verified full payment activates plan; replayed webhook is ignored", async () => {
    const r = await handlePaystackEvent(evBody("ref-ok", 3000000), okVerify(3000000, "navigator"));
    assert.equal(r.handled, true);
    const ent = await getEntitlement(uid); assert.equal(ent.planCode, "navigator"); assert.equal(ent.status, "active"); assert.equal(ent.rank, 2);
    const again = await handlePaystackEvent(evBody("ref-ok", 3000000), okVerify(3000000, "navigator"));
    assert.equal(again.handled, false);
    const n = await query<{ n: string }>("SELECT COUNT(*)::text n FROM payments WHERE reference = 'ref-ok'"); assert.equal(n[0].n, "1");
  });

  await t("subscription events: codes stored, payment failure → past_due, cancel keeps access until period end", async () => {
    await handlePaystackEvent(JSON.stringify({ event: "subscription.create", data: { subscription_code: "SUB_x", email_token: "tok", customer: { email: "tester@example.com" } } }));
    assert.equal((await query<{ c: string }>("SELECT paystack_subscription_code c FROM subscriptions WHERE user_id=$1", [uid]))[0].c, "SUB_x");
    await handlePaystackEvent(JSON.stringify({ event: "invoice.payment_failed", data: { subscription: { subscription_code: "SUB_x" }, id: 1 } }));
    assert.equal((await getEntitlement(uid)).status, "past_due");
    await handlePaystackEvent(JSON.stringify({ event: "subscription.disable", data: { subscription_code: "SUB_x", id: 2 } }));
    const ent = await getEntitlement(uid); assert.equal(ent.status, "cancelled"); assert.ok(ent.cancelAtPeriodEnd); assert.ok(ent.rank === 2, "still entitled until the paid period ends");
    sqlExec(`UPDATE subscriptions SET current_period_end = NOW() - INTERVAL '1 minute' WHERE user_id = '${uid}'`);
    assert.equal((await getEntitlement(uid)).status, "none", "expired period removes access");
    sqlExec(`UPDATE subscriptions SET status='active', current_period_end = NOW() + INTERVAL '30 days' WHERE user_id = '${uid}'`);
  });

  // Entitlements -----------------------------------------------------------
  await t("plan limits enforced server-side (strategy, instrument, timeframe, scan interval, bot count)", async () => {
    const ent = await getEntitlement(uid); // navigator
    const base = { name: "My bot", provider: "binance", instruments: ["BTCUSDT"], timeframes: ["1h"], strategy: "trend_following", settings: {}, risk: {}, scanMinutes: 60 };
    const ok = await validateBot(uid, base, ent); assert.equal(ok.marketType, "crypto");
    await assert.rejects(validateBot(uid, { ...base, strategy: "order_block" }, ent), /requires the Pilot plan/);
    await assert.rejects(validateBot(uid, { ...base, strategy: "smc_ict" }, ent), /requires the Pro plan/);
    await assert.rejects(validateBot(uid, { ...base, timeframes: ["5min"] }, ent), /not included in your plan/);
    await assert.rejects(validateBot(uid, { ...base, scanMinutes: 10 }, ent), /at most every 30/);
    await assert.rejects(validateBot(uid, { ...base, instruments: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BTCUSDT", "X1"] }, ent), /instruments/);
    await assert.rejects(validateBot(uid, { ...base, instruments: ["FAKE"] }, ent), /not available/);
    await assert.rejects(validateBot(uid, { ...base, settings: { fastEma: "7" } }, ent), /Fast EMA/);
    await assert.rejects(validateBot(uid, { ...base, provider: "nope" }, ent), /not available/);
    // disabled strategy
    sqlExec("UPDATE strategies SET enabled = FALSE WHERE slug = 'rsi_confirmation'");
    await assert.rejects(validateBot(uid, { ...base, strategy: "rsi_confirmation" }, ent), /disabled/);
    sqlExec("UPDATE strategies SET enabled = TRUE WHERE slug = 'rsi_confirmation'");
    // bot count: navigator allows 2
    for (let i = 0; i < 2; i++) sqlExec(`INSERT INTO bot_profiles (user_id,name,provider,market_type,instruments,timeframes,strategy_slug) VALUES ('${uid}','b${i}','binance','crypto','{BTCUSDT}','{1h}','trend_following')`);
    await assert.rejects(validateBot(uid, base, ent), /allows 2 bot/);
    assert.equal(await backtestsToday(uid), 0);
  });

  // Queue ------------------------------------------------------------------
  await t("queue: dedupe, priority order, claim exclusivity", async () => {
    assert.ok(await enqueue("scan_bot", { n: 1 }, { dedupeKey: "scan:1", priority: 0 }));
    assert.ok(!(await enqueue("scan_bot", { n: 1 }, { dedupeKey: "scan:1" })), "duplicate prevented");
    assert.ok(await enqueue("scan_bot", { n: 2 }, { dedupeKey: "scan:2", priority: 5 }));
    const [a, b] = await Promise.all([claimJob("w1"), claimJob("w2")]);
    assert.ok(a && b && a.id !== b.id, "two workers never claim the same job");
    assert.equal((await claimJob("w3")), null);
    await completeJob(a!.id); await completeJob(b!.id);
    assert.ok(await enqueue("scan_bot", { n: 1 }, { dedupeKey: "scan:1" }), "can re-enqueue after completion");
    const c = await claimJob("w1"); await completeJob(c!.id);
  });

  await t("queue: retry with backoff, then dead after max attempts", async () => {
    await enqueue("x", {}, { maxAttempts: 2 });
    let j = await claimJob("w1"); assert.equal(await failJob(j!.id, "boom"), "retry");
    assert.equal(await claimJob("w1"), null, "not claimable before backoff elapses");
    sqlExec("UPDATE jobs SET run_at = NOW() WHERE status = 'queued'");
    j = await claimJob("w1"); assert.equal(j!.attempts, 2);
    assert.equal(await failJob(j!.id, "boom again"), "dead");
    const st = await queueStats(); assert.equal(st.dead, 1);
  });

  await t("queue: jobs stuck on a crashed worker are recovered", async () => {
    await enqueue("y", {}, { dedupeKey: "y1" }); const j = await claimJob("crashed");
    assert.equal(await recoverStaleJobs(5), 0);
    sqlExec(`UPDATE jobs SET locked_at = NOW() - INTERVAL '10 minutes' WHERE id = ${j!.id}`);
    assert.equal(await recoverStaleJobs(5), 1);
    const again = await claimJob("w2"); assert.equal(again!.id, j!.id);
    await completeJob(again!.id);
  });

  await t("worker heartbeat → health endpoint logic", async () => {
    assert.equal((await workerHealth()).ok, false);
    await heartbeat("w-test", { version: 1 }); assert.equal((await workerHealth()).ok, true);
    sqlExec("UPDATE worker_heartbeats SET last_seen = NOW() - INTERVAL '5 minutes'");
    assert.equal((await workerHealth()).ok, false);
  });

  await t("market data parsing and cleaning (pure)", async () => {
    const now = Date.UTC(2026, 0, 2, 12, 0, 0);
    const td = parseTwelveData({ status: "ok", values: [
      { datetime: "2026-01-02 11:00:00", open: "1.1", high: "1.2", low: "1.0", close: "1.15", volume: "10" },
      { datetime: "2026-01-02 10:00:00", open: "1.0", high: "1.2", low: "0.9", close: "1.1" },
      { datetime: "2026-01-02 12:00:00", open: "1.1", high: "1.2", low: "1.0", close: "1.15" }] });
    const { candles, stale } = cleanCandles(td, "1h", now + 3_600_000 + 1000);
    assert.equal(candles.length, 3); assert.ok(candles[0].t < candles[1].t); assert.equal(stale, false);
    const forming = cleanCandles(td, "1h", now + 30 * 60_000); assert.equal(forming.candles.length, 2, "the forming candle is dropped");
    assert.equal(cleanCandles(td, "1h", now + 10 * 3_600_000).stale, true);
    assert.throws(() => parseTwelveData({ status: "error", message: "bad key" }), /bad key/);
    assert.throws(() => cleanCandles([{ t: 1, o: 1, h: 0.5, l: 2, c: 1, v: 0 }], "1h"), /invalid/);
    const bn = parseBinance([[1700000000000, "1", "2", "0.5", "1.5", "100", 0]]); assert.equal(bn[0].h, 2);
  });

  console.log(`\n${passed} platform tests passed`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
