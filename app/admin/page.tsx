import Link from "next/link";
import { DashShell } from "../../components/DashShell";
import { JsonForm, ActionButton } from "../../components/Form";
import { pageAdmin, naira, when } from "../../lib/pageAuth";
import { query } from "../../lib/db";
import { queueStats, workerHealth } from "../../lib/queue";
import { providerConfigured } from "../../lib/market";
import { env } from "../../lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

const TABS = ["overview", "users", "plans", "strategies", "instruments", "bots", "payments", "announcements", "support", "worker", "audit", "config"] as const;
const yn = [{ value: "true", label: "Yes" }, { value: "false", label: "No" }];

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await pageAdmin();
  const tab = (TABS as readonly string[]).includes((await searchParams).tab ?? "") ? (await searchParams).tab! : "overview";
  const planOpts = (await query<{ code: string; name: string }>("SELECT code, name FROM plans ORDER BY rank")).map((p) => ({ value: p.code, label: p.name }));
  let body: React.ReactNode = null;

  if (tab === "overview") {
    const [c] = await query<Record<string, string>>(`SELECT (SELECT COUNT(*) FROM app_users)::text users, (SELECT COUNT(*) FROM subscriptions WHERE current_period_end>NOW() AND status<>'expired')::text subs,
      (SELECT COUNT(*) FROM bot_profiles WHERE status='running')::text bots, (SELECT COUNT(*) FROM support_messages WHERE status='open')::text tickets`);
    const w = await workerHealth(90), q = await queueStats();
    body = <><div className="stats">{[["Users", c.users], ["Active subscriptions", c.subs], ["Running bots", c.bots], ["Open support", c.tickets], ["Queued jobs", q.queued], ["Dead jobs (24h)", q.dead]].map(([l, v]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div>
      <div className="panel">{[["Worker", w.ok], ["Twelve Data key", providerConfigured("twelvedata")], ["Groq key", !!env("GROQ_API_KEY")], ["Paystack key", !!env("PAYSTACK_SECRET_KEY")], ["Email (Resend)", !!(env("RESEND_API_KEY") && env("EMAIL_FROM"))]].map(([n, ok]) => <div className="status-row" key={String(n)}><span>{n}</span><span className={`badge ${ok ? "ok" : "bad"}`}>{ok ? "OK / configured" : "Missing"}</span></div>)}<p className="muted small">Only presence is shown. Secret values are never displayed anywhere.</p></div></>;
  }
  if (tab === "users") {
    const rows = await query<{ id: string; email: string; role: string; disabled: boolean; email_verified_at: string | null; created_at: string; plan: string | null; src: string | null }>(
      "SELECT u.id, u.email, u.role, u.disabled, u.email_verified_at, u.created_at, p.name AS plan, s.source AS src FROM app_users u LEFT JOIN subscriptions s ON s.user_id=u.id AND s.current_period_end>NOW() LEFT JOIN plans p ON p.code=s.plan_code ORDER BY u.created_at DESC LIMIT 100");
    body = <div className="stack">{rows.map((u) => <div className="panel" key={u.id}><strong>{u.email}</strong> <span className="badge">{u.role}</span> {u.disabled && <span className="badge bad">disabled</span>} {!u.email_verified_at && <span className="badge warn">unverified</span>}
      <p className="muted small">Joined {when(u.created_at)} · Plan: {u.plan ?? "none"}{u.src === "admin_grant" ? " (admin grant)" : ""}</p>
      <JsonForm compact endpoint="/api/admin" submit="Save user" extra={{ action: "user.update", userId: u.id }} fields={[{ name: "role", label: "Role", type: "select", options: [{ value: "user", label: "user" }, { value: "admin", label: "admin" }], defaultValue: u.role }, { name: "disabled", label: "Disabled", type: "checkbox", defaultValue: u.disabled }, { name: "verifyEmail", label: "Mark email verified", type: "checkbox" }]} />
      <JsonForm compact endpoint="/api/admin" submit="Grant test plan" extra={{ action: "user.grant_plan", userId: u.id }} fields={[{ name: "planCode", label: "Plan", type: "select", options: planOpts }, { name: "days", label: "Days", type: "number", defaultValue: 30 }]} />
      {u.src === "admin_grant" && <ActionButton endpoint="/api/admin" body={{ action: "user.revoke_plan", userId: u.id }} label="Revoke granted plan" danger />}</div>)}</div>;
  }
  if (tab === "plans") {
    const rows = await query<{ code: string; name: string; price_kobo: string; limits: unknown; active: boolean; paystack_plan_code: string | null }>("SELECT code, name, price_kobo::text, limits, active, paystack_plan_code FROM plans ORDER BY rank");
    body = <div className="stack"><ActionButton endpoint="/api/admin" body={{ action: "plans.sync_paystack" }} label="Create missing Paystack plans" />{rows.map((p) => <div className="panel" key={p.code}><strong>{p.name}</strong> <span className="muted small">({naira(p.price_kobo)}) · Paystack: {p.paystack_plan_code ?? "not created"}</span>
      <JsonForm endpoint="/api/admin" submit="Save plan" extra={{ action: "plan.update", code: p.code }} fields={[{ name: "name", label: "Name", defaultValue: p.name }, { name: "priceNaira", label: "Price (₦ / month)", type: "number", defaultValue: Number(p.price_kobo) / 100 }, { name: "limits", label: "Limits (JSON)", type: "textarea", defaultValue: JSON.stringify(p.limits, null, 2) }, { name: "active", label: "Active", type: "select", options: yn, defaultValue: String(p.active) }]} />
      <p className="muted small">Changing a price does not change existing Paystack plans; create a new Paystack plan if the price changes.</p></div>)}</div>;
  }
  if (tab === "strategies") {
    const rows = await query<{ slug: string; name: string; enabled: boolean; min_plan_code: string }>("SELECT slug, name, enabled, min_plan_code FROM strategies ORDER BY sort_order");
    body = <div className="stack">{rows.map((s) => <div className="panel" key={s.slug}><strong>{s.name}</strong><JsonForm compact endpoint="/api/admin" submit="Save" extra={{ action: "strategy.update", slug: s.slug }} fields={[{ name: "enabled", label: "Enabled", type: "select", options: yn, defaultValue: String(s.enabled) }, { name: "minPlan", label: "Minimum plan", type: "select", options: planOpts, defaultValue: s.min_plan_code }]} /></div>)}</div>;
  }
  if (tab === "instruments") {
    const rows = await query<{ symbol: string; provider: string; provider_symbol: string; market_type: string; min_plan_code: string; enabled: boolean }>("SELECT * FROM instruments ORDER BY provider, market_type, symbol");
    body = <><div className="panel"><h2>Add or update an instrument</h2><JsonForm endpoint="/api/admin" submit="Save instrument" extra={{ action: "instrument.upsert" }} fields={[
      { name: "provider", label: "Data provider", type: "select", options: [{ value: "twelvedata", label: "Twelve Data" }, { value: "binance", label: "Binance" }] }, { name: "symbol", label: "Display symbol" }, { name: "providerSymbol", label: "Provider symbol", required: false, help: "Exactly as the provider spells it (e.g. EUR/USD or BTCUSDT)." },
      { name: "market", label: "Market", type: "select", options: ["forex", "metals", "crypto", "indices"].map((m) => ({ value: m, label: m })) }, { name: "minPlan", label: "Minimum plan", type: "select", options: planOpts }, { name: "enabled", label: "Enabled", type: "select", options: yn }]} /></div>
      <div className="table-wrap mt"><table><thead><tr><th>Symbol</th><th>Provider</th><th>Market</th><th>Min plan</th><th>Enabled</th></tr></thead><tbody>{rows.map((i) => <tr key={i.provider + i.symbol}><td>{i.symbol}</td><td>{i.provider}</td><td>{i.market_type}</td><td>{i.min_plan_code}</td><td>{String(i.enabled)}</td></tr>)}</tbody></table></div></>;
  }
  if (tab === "bots") {
    const rows = await query<{ id: string; name: string; email: string; status: string; strategy_slug: string; last_scan_at: string | null }>("SELECT b.id, b.name, u.email, b.status, b.strategy_slug, b.last_scan_at FROM bot_profiles b JOIN app_users u ON u.id=b.user_id ORDER BY b.updated_at DESC LIMIT 100");
    body = <div className="table-wrap"><table><thead><tr><th>Bot</th><th>Owner</th><th>Strategy</th><th>Status</th><th>Last scan</th><th></th></tr></thead><tbody>{rows.map((b) => <tr key={b.id}><td>{b.name}</td><td>{b.email}</td><td>{b.strategy_slug}</td><td>{b.status}</td><td>{when(b.last_scan_at)}</td><td>{b.status === "running" && <ActionButton endpoint="/api/admin" body={{ action: "bot.pause", botId: b.id }} label="Pause" />}</td></tr>)}</tbody></table></div>;
  }
  if (tab === "payments") {
    const rows = await query<{ reference: string; email: string | null; plan_code: string; amount_kobo: string; status: string; created_at: string }>("SELECT p.reference, u.email, p.plan_code, p.amount_kobo::text, p.status, p.created_at FROM payments p LEFT JOIN app_users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 100");
    body = <div className="table-wrap"><table><thead><tr><th>Date</th><th>User</th><th>Plan</th><th>Amount</th><th>Status</th><th>Reference</th></tr></thead><tbody>{rows.map((p) => <tr key={p.reference}><td>{when(p.created_at)}</td><td>{p.email}</td><td>{p.plan_code}</td><td>{naira(p.amount_kobo)}</td><td>{p.status}</td><td className="small">{p.reference}</td></tr>)}</tbody></table></div>;
  }
  if (tab === "announcements") {
    const rows = await query<{ id: string; title: string; severity: string; active: boolean }>("SELECT id::text, title, severity, active FROM announcements ORDER BY created_at DESC LIMIT 30");
    body = <><div className="panel"><JsonForm endpoint="/api/admin" submit="Publish" resetOnSuccess extra={{ action: "announcement.create" }} fields={[{ name: "title", label: "Title" }, { name: "text", label: "Message", type: "textarea" }, { name: "severity", label: "Severity", type: "select", options: ["info", "warning", "incident"].map((v) => ({ value: v, label: v })) }]} /></div>
      <div className="stack mt">{rows.map((a) => <div className="panel" key={a.id}>{a.title} <span className="badge">{a.severity}</span> <span className={`badge ${a.active ? "ok" : ""}`}>{a.active ? "live" : "hidden"}</span> <ActionButton endpoint="/api/admin" body={{ action: "announcement.toggle", id: Number(a.id) }} label={a.active ? "Hide" : "Show"} /></div>)}</div></>;
  }
  if (tab === "support") {
    const rows = await query<{ id: string; email: string; subject: string; body: string; status: string; created_at: string }>("SELECT id::text, email, subject, body, status, created_at FROM support_messages ORDER BY (status='open') DESC, created_at DESC LIMIT 50");
    body = <div className="stack">{rows.map((m) => <div className="panel" key={m.id}><strong>{m.subject}</strong> <span className={`badge ${m.status === "open" ? "warn" : "ok"}`}>{m.status}</span><p className="muted small">{m.email} · {when(m.created_at)}</p><p className="pre">{m.body}</p>{m.status === "open" && <ActionButton endpoint="/api/admin" body={{ action: "support.resolve", id: Number(m.id) }} label="Mark resolved" />}</div>)}</div>;
  }
  if (tab === "worker") {
    const w = await workerHealth(90), q = await queueStats();
    const dead = await query<{ id: string; kind: string; last_error: string | null; finished_at: string | null }>("SELECT id::text, kind, last_error, finished_at FROM jobs WHERE status='dead' ORDER BY finished_at DESC LIMIT 20");
    body = <><div className="panel"><h2>{w.ok ? "Worker online" : "No recent worker heartbeat"}</h2>{w.workers.map((x) => <p key={x.workerId} className="small">{x.workerId}: {x.ageSeconds}s ago</p>)}<p className="muted small">Queue: {q.queued} queued · {q.running} running · {q.dead} dead (24h). Monitor <code>/api/worker/health</code> with UptimeRobot.</p></div>
      <div className="table-wrap mt"><table><thead><tr><th>Dead job</th><th>Error</th><th>When</th><th></th></tr></thead><tbody>{dead.map((j) => <tr key={j.id}><td>{j.kind} #{j.id}</td><td className="small">{j.last_error}</td><td>{when(j.finished_at)}</td><td><ActionButton endpoint="/api/admin" body={{ action: "job.retry", id: Number(j.id) }} label="Retry" /></td></tr>)}</tbody></table></div></>;
  }
  if (tab === "audit") {
    const rows = await query<{ id: string; created_at: string; email: string | null; action: string; target_type: string | null; target_id: string | null; ip: string | null }>("SELECT a.id::text, a.created_at, u.email, a.action, a.target_type, a.target_id, a.ip FROM audit_logs a LEFT JOIN app_users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT 150");
    body = <div className="table-wrap"><table><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th></tr></thead><tbody>{rows.map((a) => <tr key={a.id}><td>{when(a.created_at)}</td><td>{a.email ?? "system/anonymous"}</td><td>{a.action}</td><td className="small">{a.target_type} {a.target_id}</td><td className="small">{a.ip}</td></tr>)}</tbody></table></div>;
  }
  if (tab === "config") {
    const rows = await query<{ key: string; value: string }>("SELECT key, value FROM app_config WHERE key IN ('support_email','maintenance_mode') ORDER BY key");
    body = <div className="stack">{rows.map((c) => <div className="panel" key={c.key}><JsonForm compact endpoint="/api/admin" submit="Save" extra={{ action: "config.set", key: c.key }} fields={[{ name: "value", label: c.key, defaultValue: c.value }]} /></div>)}<p className="muted small">API keys and secrets are environment variables on Vercel/your worker host. They cannot be viewed or edited here.</p></div>;
  }

  return (
    <DashShell user={user} active="/admin" title="Admin dashboard" admin>
      <div className="tabs">{TABS.map((t) => <Link key={t} className={`tab ${t === tab ? "on" : ""}`} href={`/admin?tab=${t}`}>{t}</Link>)}</div>
      {body}
    </DashShell>
  );
}
