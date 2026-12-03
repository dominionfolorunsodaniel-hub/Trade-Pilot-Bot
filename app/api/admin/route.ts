import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { audit } from "../../../lib/audit";
import { HttpError } from "../../../lib/auth";
import { intRange, oneOf, str } from "../../../lib/validate";
import { createPlan } from "../../../lib/paystack";
import { STRATEGY_META } from "../../../lib/strategies/registry";

export const runtime = "nodejs";

const CONFIG_KEYS = ["support_email", "maintenance_mode"] as const; // never secrets
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const code = (v: unknown, name: string) => str(v, name, 2, 40).toLowerCase();
const bool = (v: unknown) => v === true || v === "true";

/** One audited admin endpoint. Every action requires the admin role and a same-origin request. */
export const POST = route({ auth: "admin", limit: { name: "admin", max: 200, seconds: 3600 } }, async ({ user, body, ip }) => {
  const action = str(body.action, "Action", 3, 40);
  const done = async (target: string, id: string, meta: Record<string, unknown> = {}) => { await audit(user!.id, `admin.${action}`, target, id, meta, ip); return {}; };

  switch (action) {
    case "user.update": {
      const id = str(body.userId, "User", 36, 36); if (!UUID.test(id)) throw new HttpError(400, "Invalid user");
      const role = oneOf(body.role, ["user", "admin"] as const, "Role");
      if (id === user!.id && (role !== "admin" || bool(body.disabled))) throw new HttpError(400, "You cannot demote or disable your own account.");
      await query("UPDATE app_users SET role=$2, disabled=$3, email_verified_at = CASE WHEN $4::boolean THEN COALESCE(email_verified_at, NOW()) ELSE email_verified_at END, updated_at=NOW() WHERE id=$1 RETURNING id", [id, role, bool(body.disabled), bool(body.verifyEmail)]);
      if (bool(body.disabled)) await query("DELETE FROM sessions WHERE user_id=$1 RETURNING id", [id]);
      return done("user", id, { role, disabled: bool(body.disabled), verifyEmail: bool(body.verifyEmail) });
    }
    case "user.grant_plan": {
      const id = str(body.userId, "User", 36, 36); if (!UUID.test(id)) throw new HttpError(400, "Invalid user");
      const plan = code(body.planCode, "Plan"); const days = intRange(body.days, "Days", 1, 365);
      const p = await queryOne("SELECT code FROM plans WHERE code=$1", [plan]); if (!p) throw new HttpError(404, "Plan not found");
      await query(
        `INSERT INTO subscriptions (user_id, plan_code, status, source, current_period_end) VALUES ($1,$2,'active','admin_grant', NOW() + ($3 * INTERVAL '1 day'))
         ON CONFLICT (user_id) DO UPDATE SET plan_code=$2, status='active', source='admin_grant', cancel_at_period_end=FALSE, current_period_end=NOW() + ($3 * INTERVAL '1 day'),
           paystack_subscription_code=NULL, paystack_email_token=NULL, updated_at=NOW() RETURNING id`, [id, plan, days]);
      return done("user", id, { plan, days });
    }
    case "user.revoke_plan": {
      const id = str(body.userId, "User", 36, 36); if (!UUID.test(id)) throw new HttpError(400, "Invalid user");
      await query("UPDATE subscriptions SET status='expired', current_period_end=NOW(), updated_at=NOW() WHERE user_id=$1 AND source='admin_grant' RETURNING id", [id]);
      return done("user", id);
    }
    case "plan.update": {
      const c = code(body.code, "Plan"); const naira = intRange(body.priceNaira, "Price", 0, 100_000_000);
      let limits: unknown; try { limits = JSON.parse(String(body.limits)); } catch { throw new HttpError(400, "Limits must be valid JSON"); }
      const l = limits as Record<string, unknown>;
      for (const k of ["max_bots", "max_instruments_per_bot", "max_backtests_per_day", "min_scan_minutes", "priority"]) if (!Number.isInteger(l[k])) throw new HttpError(400, `Limits need an integer "${k}"`);
      if (!Array.isArray(l.timeframes)) throw new HttpError(400, 'Limits need a "timeframes" list');
      await query("UPDATE plans SET name=$2, price_kobo=$3, limits=$4::jsonb, active=$5, updated_at=NOW() WHERE code=$1 RETURNING code", [c, str(body.name, "Name", 2, 40), naira * 100, JSON.stringify(limits), bool(body.active)]);
      return done("plan", c, { priceNaira: naira });
    }
    case "plans.sync_paystack": {
      const plans = await query<{ code: string; name: string; price_kobo: string }>("SELECT code, name, price_kobo::text FROM plans WHERE active AND paystack_plan_code IS NULL ORDER BY rank");
      for (const p of plans) { const c = await createPlan({ name: p.name, amountKobo: Number(p.price_kobo) }); await query("UPDATE plans SET paystack_plan_code=$2 WHERE code=$1 RETURNING code", [p.code, c.plan_code]); }
      return done("plan", "all", { created: plans.length });
    }
    case "strategy.update": {
      const slug = code(body.slug, "Strategy"); if (!STRATEGY_META[slug] && slug !== "auto") throw new HttpError(404, "Strategy not found");
      const minPlan = code(body.minPlan, "Plan"); if (!(await queryOne("SELECT code FROM plans WHERE code=$1", [minPlan]))) throw new HttpError(404, "Plan not found");
      await query("UPDATE strategies SET enabled=$2, min_plan_code=$3 WHERE slug=$1 RETURNING slug", [slug, bool(body.enabled), minPlan]);
      return done("strategy", slug, { enabled: bool(body.enabled), minPlan });
    }
    case "instrument.upsert": {
      const provider = oneOf(body.provider, ["twelvedata", "binance"] as const, "Provider");
      const symbol = str(body.symbol, "Symbol", 2, 20).toUpperCase(); const ps = str(body.providerSymbol || body.symbol, "Provider symbol", 2, 30);
      const market = oneOf(body.market, ["forex", "metals", "crypto", "indices"] as const, "Market");
      const minPlan = code(body.minPlan, "Plan");
      await query(`INSERT INTO instruments (symbol, provider, provider_symbol, market_type, min_plan_code, enabled) VALUES ($1,$2,$3,$4,$5,$6)
                   ON CONFLICT (provider, symbol) DO UPDATE SET provider_symbol=$3, market_type=$4, min_plan_code=$5, enabled=$6 RETURNING symbol`, [symbol, provider, ps, market, minPlan, bool(body.enabled)]);
      return done("instrument", `${provider}:${symbol}`);
    }
    case "announcement.create": {
      const sev = oneOf(body.severity, ["info", "warning", "incident"] as const, "Severity");
      const r = await queryOne<{ id: string }>("INSERT INTO announcements (title, body, severity) VALUES ($1,$2,$3) RETURNING id::text", [str(body.title, "Title", 3, 100), str(body.text, "Text", 3, 1000), sev]);
      return done("announcement", r!.id);
    }
    case "announcement.toggle": {
      const id = intRange(body.id, "Id", 1, 1e9);
      await query("UPDATE announcements SET active = NOT active WHERE id=$1 RETURNING id", [id]);
      return done("announcement", String(id));
    }
    case "support.resolve": {
      const id = intRange(body.id, "Id", 1, 1e9);
      await query("UPDATE support_messages SET status='resolved' WHERE id=$1 RETURNING id", [id]);
      return done("support", String(id));
    }
    case "config.set": {
      const key = oneOf(body.key, CONFIG_KEYS, "Key"); const value = str(body.value, "Value", 1, 200);
      if (key === "maintenance_mode") oneOf(value, ["on", "off"] as const, "Value");
      await query("INSERT INTO app_config (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW() RETURNING key", [key, value]);
      return done("config", key);
    }
    case "bot.pause": {
      const id = str(body.botId, "Bot", 36, 36); if (!UUID.test(id)) throw new HttpError(400, "Invalid bot");
      await query("UPDATE bot_profiles SET status='paused', status_reason='Paused by admin', next_scan_at=NULL WHERE id=$1 RETURNING id", [id]);
      return done("bot", id);
    }
    case "job.retry": {
      const id = intRange(body.id, "Id", 1, 1e12);
      await query("UPDATE jobs SET status='queued', attempts=0, run_at=NOW(), last_error=NULL WHERE id=$1 AND status='dead' RETURNING id", [id]);
      return done("job", String(id));
    }
    default:
      throw new HttpError(400, "Unknown admin action");
  }
});
