# Trade Pilot Bot

Subscription SaaS for rules-based market analysis (Next.js on Vercel + a separate worker + Neon Postgres).
It reads real market candles, applies strategy rules, and reports setups or "No valid setup". It does **not** place trades, hold funds, ask for broker passwords, or promise profit.

## What is in the code
- Accounts: scrypt password hashing, DB-backed sessions (HTTP-only, SameSite cookies, token hash stored), email verification, password reset, login/register rate limits, same-origin (CSRF) check on every mutation, audit log.
- Plans (Scout → Ultimate, ₦ prices editable in Admin) with limits enforced **server-side** (`lib/entitlements.ts`).
- 10 strategies with per-strategy settings validated on the server (`lib/strategies/*`), backtester, optional Groq plain-English summary (wording only).
- Data connectors: Twelve Data (key needed) and Binance public candles. Add more in `lib/market.ts`.
- Worker (`worker/index.ts`): DB job queue, dedupe, retries with backoff, stale-lock recovery, heartbeat, scheduler, maintenance.
- Paystack: checkout, signed webhook (HMAC-SHA512 of raw body) + server-to-server re-verification + amount check, cancel, update-card link.
- Pages: landing, pricing/comparison, auth, dashboard (overview, bots, wizard, analyse/backtest, activity, strategies, billing, settings), admin (users, plans, strategies, instruments, bots, payments, announcements, support, worker, audit, config), status, legal placeholders.

## Deploy
1. **Database (Neon SQL Editor):** run `db/schema.sql` once (already done if you used the old version), then `db/migrations/002_saas_core.sql` (safe to re-run).
2. **Vercel → Settings → Environment Variables:** every variable in `.env.example`. Redeploy.
3. **Worker host** (Railway, Fly.io, a VPS, etc. — not Vercel): deploy this same repo with start command `npm run worker` (or use `Dockerfile.worker`). Give it `DATABASE_URL`, `TWELVEDATA_API_KEY`, `GROQ_API_KEY`, `MARKET_REQUESTS_PER_MINUTE`.
4. **Paystack:** set `PAYSTACK_SECRET_KEY` (test key first). Dashboard → Settings → API & Webhooks → webhook URL `https://YOUR-SITE/api/paystack/webhook`. Then Admin → Plans → "Create missing Paystack plans".
5. **UptimeRobot:** monitor `https://YOUR-SITE/api/health` and `https://YOUR-SITE/api/worker/health` (503 when the worker stops).
6. Delete the old folder `app/API` (capital letters) — it is replaced by `app/api/health`.

## Admin and test accounts (no passwords in code)
1. Your brother registers normally at `/register` with his own email and password (use a second email for the customer test account).
2. You promote him with the database: Neon SQL Editor →
   `UPDATE app_users SET role='admin', email_verified_at=NOW() WHERE lower(email)=lower('brother@example.com');`
   (or `npx tsx scripts/promote-admin.ts brother@example.com` where DATABASE_URL is set).
3. As admin he opens Admin → Users and uses **Grant test plan** on the customer account to test plans and limits for N days; "Revoke granted plan" removes it. Test locked strategies by granting Scout, then trying Pilot-level strategies.
4. Unauthorized access test: a normal user opening `/admin` is redirected, and `POST /api/admin` returns 403.
First admin: register your own account, then run the SQL above for yourself.

## Status: honest list
Tested here (automated): 10 strategy tests (indicators, crafted sweep/FVG detection, validation, deterministic backtest) and 19 platform tests run against a real PostgreSQL 16 (migration run twice, accounts, sessions, reset, rate limit, entitlements, payments incl. wrong-amount/replay, queue claim/dedupe/retry/recovery, heartbeat). TypeScript type-check passes.

**Not tested / not possible in my sandbox:** `next build` and ESLint (no package install access), the real Neon driver, the browser UI, and any live Twelve Data / Groq / Paystack / Resend call. Run `npm install && npm run build` first; if the build prints errors, send them to me. Paystack webhook payload field names were written defensively from documentation and must be confirmed with a Paystack **test** payment. The Groq endpoint/model are standard OpenAI-compatible values; confirm with one test run.

**Needs your credentials:** DATABASE_URL, TWELVEDATA_API_KEY (free plan = 8 req/min, so few instruments), GROQ_API_KEY, PAYSTACK_SECRET_KEY, RESEND_API_KEY + a verified sender domain, a worker host.
**Needs an adult/guardian and a lawyer:** Paystack business registration and going live; Terms and Privacy pages are placeholders.
Backtests ignore spread/slippage; strategy results are not validated for profitability.
