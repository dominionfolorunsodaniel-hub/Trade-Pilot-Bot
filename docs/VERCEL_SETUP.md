# Vercel environment variables (website)

## How to get there (on Android)
1. Open https://vercel.com in Chrome and sign in. Tap ⋮ → tick **Desktop site** (the settings pages are easier).
2. Tap your project **trade-pilot-bot**.
3. Tap **Settings** (top tabs) → **Environment Variables** (left menu).
4. For each row below: type the **Key**, paste the **Value**, leave Production + Preview + Development ticked, tap **Save**.
5. IMPORTANT: after adding or changing variables go to **Deployments** → ⋮ on the latest one → **Redeploy**. Variables only apply to new deployments.

| Key | Where the value comes from | Needed on |
|---|---|---|
| DATABASE_URL | Neon dashboard → your project → Connect → copy the **pooled** connection string | Vercel + worker |
| APP_URL | Your site address, e.g. https://trade-pilot-bot.vercel.app (no trailing slash) | Vercel + worker |
| CREDENTIAL_ENCRYPTION_KEY | In Termux run: `openssl rand -base64 32` (or `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). Save a copy somewhere private. If you lose it, saved broker keys cannot be decrypted. NEVER change it after customers connect. | Vercel + worker (same value) |
| TWELVEDATA_API_KEY | twelvedata.com → sign up → Dashboard → API Keys | Vercel + worker |
| GROQ_API_KEY | console.groq.com → API Keys → Create | Vercel + worker |
| PAYSTACK_SECRET_KEY | Paystack Dashboard → Settings → API Keys & Webhooks → **Test Secret Key** (sk_test_…) first | Vercel |
| RESEND_API_KEY | resend.com → API Keys | Vercel + worker |
| EMAIL_FROM | e.g. `Trade Pilot Bot <no-reply@yourdomain.com>` (domain must be verified in Resend) | Vercel + worker |
| MARKET_REQUESTS_PER_MINUTE | `8` on the Twelve Data free plan | worker |
| AUTO_TRADING_ENABLED | `false` for now. Set `true` ONLY on the worker, ONLY after testnet testing | worker |

Rules: never put a secret in a variable starting with NEXT_PUBLIC_. Never paste keys into GitHub or chat.

# Neon
Neon SQL Editor: run these files in order, one at a time: `db/migrations/002_saas_core.sql`, `db/migrations/003_broker_execution.sql`, then `db/migrations/004_auto_strategy.sql`. The earlier guide referred to `db/schema.sql`, but that file is not included in this ZIP; migration 002 creates the required base tables.

# Make yourself admin
Register on the site, then in the Neon SQL Editor:
UPDATE app_users SET role='admin', email_verified_at=NOW() WHERE lower(email)=lower('YOUR_EMAIL');
Admins have unlimited access to every feature.
