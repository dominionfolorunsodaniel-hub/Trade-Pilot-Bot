-- Two-step verification (safe to run more than once). Run after 004.
CREATE TABLE IF NOT EXISTS user_2fa (
  user_id UUID PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  secret_enc TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_step BIGINT NOT NULL DEFAULT 0,
  backup_hashes TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
