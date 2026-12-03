-- Trade Pilot Bot — core SaaS schema (idempotent; safe to run more than once).
-- This migration creates the base tables required by this version. Run it first in the Neon SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Accounts & sessions ----------
CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  email_verified_at TIMESTAMPTZ,
  disabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_users_email ON app_users (lower(email));

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS email_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('verify','reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- ---------- Plans & billing ----------
CREATE TABLE IF NOT EXISTS plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rank INTEGER NOT NULL UNIQUE,
  price_kobo BIGINT NOT NULL CHECK (price_kobo >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  paystack_plan_code TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL REFERENCES plans(code),
  status TEXT NOT NULL CHECK (status IN ('active','past_due','cancelled','expired')),
  source TEXT NOT NULL DEFAULT 'paystack' CHECK (source IN ('paystack','admin_grant')),
  paystack_subscription_code TEXT,
  paystack_email_token TEXT,
  current_period_end TIMESTAMPTZ NOT NULL,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- one live subscription row per user
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscriptions_user ON subscriptions(user_id);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  reference TEXT NOT NULL UNIQUE,
  plan_code TEXT REFERENCES plans(code),
  amount_kobo BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN',
  status TEXT NOT NULL CHECK (status IN ('pending','success','failed')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------- Strategy / instrument registry ----------
CREATE TABLE IF NOT EXISTS strategies (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  min_plan_code TEXT NOT NULL REFERENCES plans(code),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS instruments (
  symbol TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_symbol TEXT NOT NULL,
  market_type TEXT NOT NULL CHECK (market_type IN ('forex','metals','crypto','indices')),
  min_plan_code TEXT NOT NULL REFERENCES plans(code),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (provider, symbol)
);

-- ---------- Bots, analysis, backtests ----------
CREATE TABLE IF NOT EXISTS bot_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  market_type TEXT NOT NULL,
  instruments TEXT[] NOT NULL,
  timeframes TEXT[] NOT NULL,
  strategy_slug TEXT NOT NULL REFERENCES strategies(slug),
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  risk JSONB NOT NULL DEFAULT '{}'::jsonb,
  scan_minutes INTEGER NOT NULL DEFAULT 15,
  status TEXT NOT NULL DEFAULT 'stopped' CHECK (status IN ('stopped','running','paused')),
  status_reason TEXT,
  last_scan_at TIMESTAMPTZ,
  next_scan_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bots_user ON bot_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_bots_due ON bot_profiles(next_scan_at) WHERE status = 'running';

CREATE TABLE IF NOT EXISTS analyses (
  id BIGSERIAL PRIMARY KEY,
  bot_id UUID REFERENCES bot_profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  strategy_slug TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('setup','no_setup','data_error','stale_data')),
  result JSONB NOT NULL,
  fingerprint TEXT,
  data_timestamp TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analyses_user ON analyses(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analyses_bot ON analyses(bot_id, created_at DESC);
-- prevents the worker from recording the same setup twice
CREATE UNIQUE INDEX IF NOT EXISTS uq_analyses_setup ON analyses(bot_id, fingerprint) WHERE outcome = 'setup';

CREATE TABLE IF NOT EXISTS backtests (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  strategy_slug TEXT NOT NULL,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_backtests_user ON backtests(user_id, created_at DESC);

-- ---------- Job queue & worker ----------
CREATE TABLE IF NOT EXISTS jobs (
  id BIGSERIAL PRIMARY KEY,
  kind TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed','dead')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_by TEXT,
  locked_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_jobs_claim ON jobs(priority DESC, run_at) WHERE status = 'queued';
-- duplicate-job prevention: only one queued/running job per dedupe key
CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_dedupe ON jobs(dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued','running');

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  worker_id TEXT PRIMARY KEY,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  info JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- ---------- Admin / support / config ----------
CREATE TABLE IF NOT EXISTS announcements (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','incident')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_messages (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create/extend the audit table without dropping existing audit records
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_auth_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_user_id UUID;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip TEXT;

-- ---------- Seed data (editable later from the admin dashboard) ----------
-- limits: max_bots, max_instruments_per_bot, max_backtests_per_day, min_scan_minutes, priority, timeframes
INSERT INTO plans (code, name, rank, price_kobo, limits, features) VALUES
 ('scout','Scout',1,1500000,
  '{"max_bots":1,"max_instruments_per_bot":2,"max_backtests_per_day":5,"min_scan_minutes":60,"priority":0,"timeframes":["1h","4h","1day"]}',
  '["Basic trend analysis","Breakout and retest","Moving-average confluence","Limited instruments","Basic backtesting"]'),
 ('navigator','Navigator',2,3000000,
  '{"max_bots":2,"max_instruments_per_bot":4,"max_backtests_per_day":15,"min_scan_minutes":30,"priority":1,"timeframes":["30min","1h","4h","1day"]}',
  '["Everything in Scout","RSI confirmation","Liquidity sweeps","Fair Value Gaps","More instruments and timeframes"]'),
 ('pilot','Pilot',3,5000000,
  '{"max_bots":4,"max_instruments_per_bot":6,"max_backtests_per_day":40,"min_scan_minutes":15,"priority":2,"timeframes":["15min","30min","1h","4h","1day"]}',
  '["Everything in Navigator","BOS and CHoCH","Order-block analysis","Supply and demand","More backtests and bot profiles"]'),
 ('pro','Pro',4,8500000,
  '{"max_bots":8,"max_instruments_per_bot":10,"max_backtests_per_day":100,"min_scan_minutes":10,"priority":3,"timeframes":["5min","15min","30min","1h","4h","1day"]}',
  '["Everything in Pilot","SMC/ICT confluence strategy","More instruments and profiles","Detailed analytics","Extended backtesting limits"]'),
 ('elite','Elite',5,15000000,
  '{"max_bots":15,"max_instruments_per_bot":15,"max_backtests_per_day":250,"min_scan_minutes":5,"priority":4,"timeframes":["5min","15min","30min","1h","4h","1day"]}',
  '["Everything in Pro","Higher usage limits","More strategy profiles","Advanced performance reports"]'),
 ('ultimate','Ultimate',6,25000000,
  '{"max_bots":30,"max_instruments_per_bot":25,"max_backtests_per_day":600,"min_scan_minutes":5,"priority":5,"timeframes":["1min","5min","15min","30min","1h","4h","1day"]}',
  '["Everything in Elite","Highest available limits","Full strategy library","Highest scanning priority","Advanced analytics"]')
ON CONFLICT (code) DO NOTHING;

INSERT INTO strategies (slug, name, description, min_plan_code, sort_order) VALUES
 ('trend_following','Trend following','Trades in the direction of a fast/slow EMA trend with an ATR-based stop.','scout',1),
 ('breakout_retest','Breakout and retest','Looks for a close beyond a recent range, then a retest of the broken level.','scout',2),
 ('ma_confluence','Moving-average confluence','Requires 20/50/200 EMAs stacked in order and sloping the same way.','scout',3),
 ('rsi_confirmation','RSI confirmation','Pullback entries in a trend, confirmed by RSI turning back from an extreme.','navigator',4),
 ('liquidity_sweep','Liquidity sweep','Detects a wick that takes out a swing high/low and closes back inside.','navigator',5),
 ('fair_value_gap','Fair Value Gap','Finds unfilled three-candle imbalances and price returning into them.','navigator',6),
 ('bos_choch','BOS / CHoCH','Classifies swing-structure breaks as continuation (BOS) or reversal (CHoCH).','pilot',7),
 ('order_block','Order blocks','Marks the last opposite candle before a structure-breaking displacement.','pilot',8),
 ('supply_demand','Supply and demand','Finds a tight base followed by an impulsive move, then a return to the zone.','pilot',9),
 ('smc_ict','SMC / ICT confluence','Scores sweep + structure break + FVG/order-block alignment. Needs several factors.','pro',10)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO instruments (symbol, provider, provider_symbol, market_type, min_plan_code) VALUES
 ('EUR/USD','twelvedata','EUR/USD','forex','scout'),
 ('GBP/USD','twelvedata','GBP/USD','forex','scout'),
 ('USD/JPY','twelvedata','USD/JPY','forex','navigator'),
 ('AUD/USD','twelvedata','AUD/USD','forex','navigator'),
 ('XAU/USD','twelvedata','XAU/USD','metals','navigator'),
 ('BTC/USD','twelvedata','BTC/USD','crypto','scout'),
 ('ETH/USD','twelvedata','ETH/USD','crypto','navigator'),
 ('BTCUSDT','binance','BTCUSDT','crypto','scout'),
 ('ETHUSDT','binance','ETHUSDT','crypto','scout'),
 ('SOLUSDT','binance','SOLUSDT','crypto','navigator')
ON CONFLICT (provider, symbol) DO NOTHING;

INSERT INTO app_config (key, value) VALUES
 ('support_email','support@example.com'),
 ('maintenance_mode','off')
ON CONFLICT (key) DO NOTHING;
