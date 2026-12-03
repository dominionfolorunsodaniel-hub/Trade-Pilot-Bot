# Paste everything below the line into a NEW Claude chat (on your other phone)

Attach: trade-pilot-bot-update.zip (the latest one I sent you), or tell Claude to read the GitHub repo.

---

You are continuing a project, not starting one. Project: **Trade Pilot Bot**, a subscription SaaS for rules-based market analysis and guarded spot auto-trading. Repo: https://github.com/dominionfolorunsodaniel-hub/Trade-Pilot-Bot (Next.js 15 on Vercel, Neon Postgres, Groq, Paystack, Twelve Data, Binance spot). I use an Android phone only (GitHub mobile + Termux). I am under 18, so payment/business registration and any live money must involve an adult/guardian.

## HOW TO WORK (IMPORTANT: do not burn my usage limit)
1. Do NOT rewrite or re-print the whole project. Work in small batches: one feature per turn, only touch the files that feature needs.
2. Read only the files you need (use search/grep first). Never re-read files you already read this chat.
3. Do not write long explanations, specs or recaps. Short status lines only. No repeating what already exists.
4. Run tests after each batch, not after each edit. Commands: `npx tsx tests/strategies.test.ts`, `npx tsx tests/platform.test.ts`, `npx tsx tests/execution.test.ts` (the last two need a local Postgres, see tests/pgshim.ts), `npx tsc --noEmit`.
5. After each batch, give me ONE ZIP with only changed/new files (correct folder structure). Never send the full project unless I ask.
6. If you are about to run out of room, STOP and give me: (a) the ZIP so far, (b) a 10-line "where I stopped / what is next" note I can paste into a new chat.
7. Be honest: say what was tested and what was not. Never claim it works if untested. Do not fake prices, broker connections, payments or results. Never advertise guaranteed profit.
8. Ask me at most one short question at a time, and only if blocked.

## WHAT ALREADY EXISTS (do not rebuild)
- DB: db/schema.sql (old), db/migrations/002_saas_core.sql, 003_broker_execution.sql (idempotent).
- Auth: scrypt, DB sessions, email verify/reset, CSRF same-origin check, DB rate limits, audit log (lib/auth.ts, accounts.ts, http.ts, ratelimit.ts, audit.ts).
- Plans/entitlements (Scout, Navigator, Pilot, Pro, Elite, Ultimate), enforced server-side in lib/entitlements.ts. ADMINS HAVE UNLIMITED ACCESS (rank 99, all features, auto-trade, disabled strategies).
- 10 strategies + backtester: lib/strategies/*. Data connectors: lib/market.ts (Twelve Data, Binance public). Groq wording only: lib/groq.ts.
- Worker: worker/index.ts (DB job queue lib/queue.ts, scheduler, heartbeat, retries, dedupe, execute_setup + sync_orders jobs).
- Payments: lib/paystack.ts, lib/billing.ts, /api/paystack/webhook (HMAC-SHA512 + server re-verify + amount check).
- Broker safety: lib/vault.ts (AES-256-GCM), lib/binance.ts (spot only; NO withdraw/transfer function exists; rejects keys with withdrawals/transfer/futures/margin), lib/execution.ts (market buy + OCO stop/target, long-only, USDT pairs, risk % sizing, 25% balance cap, max open trades, 5 orders/day, re-checks key permissions on every trade, flattens if protection order fails, master switch AUTO_TRADING_ENABLED).
- UI: landing, pricing, auth pages, dashboard (overview, bots, wizard, analyse/backtest, activity, strategies, brokers, billing, settings), admin dashboard (12 tabs), status page, legal placeholders.
- Tests: 10 strategy + 19 platform + 12 execution/safety tests pass; tsc passes (with stubs). NOT yet verified: `next build`, ESLint, real browser UI, real Twelve Data / Groq / Paystack / Resend / Binance calls.

## WHAT IS LEFT (in this order)
1. Get `npm install && npm run build` passing on Vercel (I will paste errors). Fix only build errors.
2. Test on Binance TESTNET end to end (connect key, setup, order, OCO, sync). Keep AUTO_TRADING_ENABLED=false in production until this passes.
3. Paystack TEST-mode purchase end to end; confirm webhook payload field names (charge.success, subscription.create, invoice.payment_failed, subscription.disable) and fix lib/billing.ts if they differ.
4. Mobile UI polish pass, loading/empty/error states, onboarding checklist, FAQ page.
5. Extras: Telegram/email alerts settings page, performance page (R-multiples per bot), admin user detail page, error monitoring (Sentry), CSP headers, 2FA for admins, daily DB backups, Terms/Privacy (needs a lawyer).
6. Before real customers: legal/regulatory advice (running automated trading for other people's accounts can be regulated in Nigeria and elsewhere), adult/guardian involvement for Paystack live and business registration.

Start by asking me which of items 1-3 I want first, then do it.
