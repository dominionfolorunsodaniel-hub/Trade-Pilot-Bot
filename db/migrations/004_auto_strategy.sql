-- Auto-select strategy mode. Idempotent. Run AFTER 003.
ALTER TABLE bot_profiles ADD COLUMN IF NOT EXISTS auto_map JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO strategies (slug, name, description, min_plan_code, sort_order) VALUES
 ('auto','Auto-select (best proven on history)','Backtests every strategy your plan allows on your instrument and timeframe, keeps the best one that also passes an out-of-sample check, and re-checks weekly. If none qualifies it stays silent. It cannot predict future profit.','scout',0)
ON CONFLICT (slug) DO NOTHING;
