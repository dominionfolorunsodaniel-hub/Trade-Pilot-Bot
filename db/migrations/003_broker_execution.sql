-- Broker connections + guarded execution. Idempotent. Run AFTER 002_saas_core.sql.

CREATE TABLE IF NOT EXISTS broker_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  broker TEXT NOT NULL CHECK (broker IN ('binance')),
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('live','testnet')),
  label TEXT NOT NULL,
  api_key_enc TEXT NOT NULL,        -- AES-256-GCM ciphertext; never returned to any client or admin
  api_secret_enc TEXT NOT NULL,     -- AES-256-GCM ciphertext
  key_hint TEXT NOT NULL,           -- last 4 characters of the API key, for display only
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conn_user ON broker_connections(user_id);

ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS connection_id UUID REFERENCES broker_connections(id) ON DELETE SET NULL;
ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS execution_mode TEXT NOT NULL DEFAULT 'alerts';
ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS risk_per_trade_pct NUMERIC(4,2) NOT NULL DEFAULT 0.5;
ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS max_open_trades INTEGER NOT NULL DEFAULT 1;
ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS notify_email BOOLEAN NOT NULL DEFAULT TRUE;
DO $$ BEGIN
  ALTER TABLE bot_profiles ADD CONSTRAINT bot_exec_mode_chk CHECK (execution_mode IN ('alerts','auto'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  bot_id UUID REFERENCES bot_profiles(id) ON DELETE SET NULL,
  connection_id UUID REFERENCES broker_connections(id) ON DELETE SET NULL,
  analysis_id BIGINT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL DEFAULT 'BUY',
  status TEXT NOT NULL CHECK (status IN ('open','closed','skipped','failed')),
  quantity NUMERIC,
  entry_price NUMERIC,
  stop_price NUMERIC,
  target_price NUMERIC,
  quote_spent NUMERIC,
  exchange_order_ids JSONB NOT NULL DEFAULT '{}'::jsonb,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- one execution attempt per analysis: a setup can never be traded twice
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_analysis ON orders(analysis_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_bot_open ON orders(bot_id) WHERE status = 'open';

-- plans: who may use auto-execution (admin can change in Admin > Plans JSON)
UPDATE plans SET limits = limits || '{"auto_trade": false}'::jsonb WHERE code IN ('scout','navigator') AND NOT (limits ? 'auto_trade');
UPDATE plans SET limits = limits || '{"auto_trade": true}'::jsonb  WHERE code IN ('pilot','pro','elite','ultimate') AND NOT (limits ? 'auto_trade');
