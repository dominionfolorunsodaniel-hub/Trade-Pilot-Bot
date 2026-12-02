-- Trade Pilot Bot initial schema.
-- Authentication is delegated to a managed provider.
-- Store its stable user ID in auth_user_id; never store raw passwords here.

CREATE TABLE IF NOT EXISTS user_profiles (
  id BIGSERIAL PRIMARY KEY,
  auth_user_id TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'admin', 'owner')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bots (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'preview'
    CHECK (status IN ('preview', 'active', 'paused', 'retired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_bot_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_profile_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  bot_id BIGINT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'trial'
    CHECK (status IN ('trial', 'active', 'expired', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE (user_profile_id, bot_id)
);

CREATE TABLE IF NOT EXISTS watchlists (
  id BIGSERIAL PRIMARY KEY,
  user_profile_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  market_type TEXT NOT NULL DEFAULT 'unknown',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_profile_id, symbol, market_type)
);

CREATE TABLE IF NOT EXISTS market_signals (
  id BIGSERIAL PRIMARY KEY,
  bot_id BIGINT REFERENCES bots(id) ON DELETE SET NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('bullish', 'bearish', 'neutral')),
  explanation TEXT NOT NULL,
  confidence_score NUMERIC(5,2),
  data_timestamp TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_alerts (
  id BIGSERIAL PRIMARY KEY,
  user_profile_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  signal_id BIGINT REFERENCES market_signals(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('web', 'email', 'telegram', 'whatsapp')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'failed', 'read')),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_profile_id BIGINT PRIMARY KEY REFERENCES user_profiles(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  web_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  telegram_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start TIME,
  quiet_hours_end TIME,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS paper_portfolios (
  id BIGSERIAL PRIMARY KEY,
  user_profile_id BIGINT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Demo portfolio',
  currency TEXT NOT NULL DEFAULT 'USD',
  virtual_balance NUMERIC(18,2) NOT NULL DEFAULT 10000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_auth_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_signals_symbol_created
  ON market_signals(symbol, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_user_created
  ON user_alerts(user_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created
  ON audit_logs(created_at DESC);

INSERT INTO bots (slug, name, description, status) VALUES
  ('market-analyst', 'Market Analyst', 'Educational market overview and data interpretation.', 'preview'),
  ('chart-pattern-ai', 'Chart Pattern AI', 'Explains patterns visible in uploaded chart images.', 'preview'),
  ('trend-monitor', 'Trend Monitor', 'Watchlist monitoring and condition-based alerts.', 'preview'),
  ('news-context-ai', 'News Context AI', 'Summarizes market news with source context.', 'preview')
ON CONFLICT (slug) DO NOTHING;
