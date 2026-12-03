# Merge and verification notes

This package combines the two uploaded Trade Pilot Bot ZIPs.

## Merge choices
- Used `trade-pilot-bot-update (2).zip` as the base because it contains the Auto-select strategy feature and its migration/test files.
- Preserved the newer Auto-select changes in the 8 files that differed between the ZIPs.
- Included the four files present only in the newer ZIP: `db/migrations/004_auto_strategy.sql`, `lib/strategies/auto.ts`, `tests/auto.test.ts`, and the auto strategy feature additions.
- Updated database setup instructions and the migration comments. The old docs instructed users to run `db/schema.sql`, but that file is not included; migration `002_saas_core.sql` creates the core tables. The correct order is 002, 003, then 004.

## Checks
- Compared file lists and contents of both ZIPs.
- Confirmed the Auto-select migration and test file are included.
- Attempted `npm install --ignore-scripts --no-audit --no-fund`, but the install timed out in this environment. Therefore TypeScript type-check, automated tests, and production build have **not** been verified after this merge.

## Before deployment
1. Back up the Neon database if it already contains live data.
2. Run migrations 002, 003, and 004 in order in Neon SQL Editor.
3. Configure the environment variables in `.env.example` on Vercel and on the worker host where applicable.
4. Run `npm install`, `npm run typecheck`, `npm test`, and `npm run build` in a local/online Node environment. Fix any reported errors before deploying.
5. Keep `AUTO_TRADING_ENABLED=false`. This project includes trading-related functionality; do not enable real execution without guardian/adult involvement and careful testnet validation.
