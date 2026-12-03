# Trade Pilot Bot

Subscription SaaS for rules-based market analysis (Next.js on Vercel + a separate worker + Neon Postgres).
It reads market candles and applies rules-based strategies. By default it reports setups or "No valid setup" and does not place orders. An optional, separately guarded Binance spot-execution feature exists in the code; it does not hold customer funds or promise profit. Market analysis and historical backtests are not guarantees of future results.

## What is in the code
- Accounts: scrypt password hashing, DB-backed sessions (HTTP-only, SameSite cookies, token hash stored), email verification, password reset, login/register rate limits, same-origin (CSRF) check on every mutation, audit log.
- Plans (Scout → Ultimate, ₦ prices editable in Admin) with limits enforced **server-side** (`lib/entitlements.ts`).
- 10 fixed strategies plus an optional Auto-select mode. Strategy settings are validated on the server (`lib/strategies/*`); the backtester and optional Groq plain-English summary are included (Groq changes wording only).
- Data connectors: Twelve Data (key needed) and Binance public candles. Add more in `lib/market.ts`.
- Worker (`worker/index.ts`): DB job queue, dedupe, retries with backoff, stale-lock recovery, heartbeat, scheduler, maintenance.
- Paystack: checkout, signed webhook (HMAC-SHA512 of raw body) + server-to-server re-verification + amount check, cancel, update-card link.
- Pages: landing, pricing/comparison, auth, dashboard (overview, bots, wizard, analyse/backtest, activity, strategies, billing, settings), admin (users, plans, strategies, instruments, bots, payments, announcements, support, worker, audit, config), status, legal placeholders.

## Deploy
1. **Database (Neon SQL Editor):** run `db/migrations/002_saas_core.sql`, then `db/migrations/003_broker_execution.sql`, then `db/migrations/004_auto_strategy.sql`. These migrations create the tables needed by this version and are designed to be safe to re-run. The old instructions referred to `db/schema.sql`, but that file is not included in this project ZIP.
2. **Vercel → Settings → Environment Variables:** every variable in `.env.example`. Redeploy.
3. **Worker host** (Railway, Fly.io, a VPS, etc. — not Vercel): deploy this same repo with start command `npm run worker` (or use `Dockerfile.worker`). Give it `DATABASE_URL`, `TWELVEDATA_API_KEY`, `GROQ_API_KEY`, `MARKET_REQUESTS_PER_MINUTE`.
4. **Paystack:** set `PAYSTACK_SECRET_KEY` (test key first). Dashboard → Settings → API & Webhooks → webhook URL `https://YOUR-SITE/api/paystack/webhook`. Then Admin → Plans → "Create missing Paystack plans".
5. **UptimeRobot:** monitor `https://YOUR-SITE/api/health` and `https://YOUR-SITE/api/worker/health` (503 when the worker stops).
6. Delete the old folder `app/API` (capital letters) — it is replaced by `app/api/health`.

## Admin and test accounts (credentials stay in environment variables)
1. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 16 characters), and optional `ADMIN_NAME` in Vercel. Keep them server-only; never use `NEXT_PUBLIC_`.
2. Log in at `/login` using those exact credentials. On the first successful login, the server creates/promotes the account to admin and marks it verified. No Neon SQL promotion is needed for the first admin.
3. From Admin → Users, grant a trusted brother's separate customer account a test plan for a limited number of days. Use separate admin and customer accounts.
4. Test unauthorized access: a normal user must be redirected from `/admin`, and `POST /api/admin` must return 403.
5. Add further admins through the admin user-management screen or the existing `scripts/promote-admin.ts` utility.

## Broker connections and auto-execution (safety design)
- Customers paste a Binance API key (Read + Spot trading only). The server asks Binance what the key can do and **rejects the key** if withdrawals, transfers, futures or margin are enabled. It is checked again before every trade; if it changed, the bot pauses.
- Keys are encrypted with AES-256-GCM (`CREDENTIAL_ENCRYPTION_KEY`), never returned to browsers or admins.
- The code has **no** withdrawal/transfer function. Trades are spot, long-only, USDT pairs, market buy + OCO stop-loss/take-profit, sized by risk % and capped at 25% of free balance, max open trades per bot, max 5 orders/day, one execution per setup. If the protection order fails the position is sold back.
- Master switch `AUTO_TRADING_ENABLED` (worker) defaults to off. Test on Binance **testnet** first. Customers default to "alerts only".
- Admins have unlimited access to every plan feature.

## Status: honest list
Tested here (automated): 12 broker/execution tests with Binance mocked (vault, signature vector from Binance docs, key rejection, sizing, OCO flow, flatten-on-failure, no duplicate trades, admin unlimited), 10 strategy tests (indicators, crafted sweep/FVG detection, validation, deterministic backtest) and 19 platform tests run against a real PostgreSQL 16 (migration run twice, accounts, sessions, reset, rate limit, entitlements, payments incl. wrong-amount/replay, queue claim/dedupe/retry/recovery, heartbeat). TypeScript type-check passes.

**Not tested / not possible in my sandbox:** `next build` and ESLint (no package install access), the real Neon driver, the browser UI, and any live Twelve Data / Groq / Paystack / Resend / **Binance** call (execution was tested only against a mock of Binance's documented API; test on Binance testnet before enabling AUTO_TRADING_ENABLED). Run `npm install && npm run build` first; if the build prints errors, send them to me. Paystack webhook payload field names were written defensively from documentation and must be confirmed with a Paystack **test** payment. The Groq endpoint/model are standard OpenAI-compatible values; confirm with one test run.

**Needs your credentials:** DATABASE_URL, TWELVEDATA_API_KEY (free plan = 8 req/min, so few instruments), GROQ_API_KEY, PAYSTACK_SECRET_KEY, RESEND_API_KEY + a verified sender domain, a worker host.
**Needs an adult/guardian and a lawyer:** Paystack business registration and going live; Terms and Privacy pages are placeholders.
Backtests ignore spread/slippage; strategy results are not validated for profitability.
