-- Paper trading and Telegram alerts (safe to run more than once). Run after 005.
CREATE TABLE IF NOT EXISTS paper_trades (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  analysis_id BIGINT NOT NULL,
  provider TEXT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  direction TEXT NOT NULL,
  entry DOUBLE PRECISION NOT NULL,
  stop DOUBLE PRECISION NOT NULL,
  target DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  r DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  UNIQUE (user_id, analysis_id)
);
CREATE TABLE IF NOT EXISTS user_telegram (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  link_code TEXT NOT NULL,
  chat_id TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
