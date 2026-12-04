-- Signal history, journal and daily loss limit (safe to run more than once). Run after 006.
CREATE TABLE IF NOT EXISTS signal_results (
  analysis_id BIGINT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  r DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS journal_entries (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT 'calm',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_limits (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  max_daily_losses INTEGER NOT NULL DEFAULT 3
);
