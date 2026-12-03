import { PublicShell } from "../../components/PublicShell";
import { query, queryOne } from "../../lib/db";
import { workerHealth } from "../../lib/queue";
import { providerConfigured } from "../../lib/market";
import { env } from "../../lib/config";
import { when } from "../../lib/pageAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "System status" };

export default async function Status() {
  let db = false;
  try { await queryOne("SELECT 1 AS ok"); db = true; } catch { /* shown as down */ }
  const worker = db ? await workerHealth(90).catch(() => null) : null;
  const notices = db ? await query<{ id: string; title: string; body: string; severity: string; created_at: string }>("SELECT id::text, title, body, severity, created_at FROM announcements WHERE active ORDER BY created_at DESC LIMIT 5").catch(() => []) : [];
  const rows: [string, boolean | null, string][] = [
    ["Website & database", db, db ? "Operational" : "Unavailable"],
    ["Analysis worker", worker ? worker.ok : null, worker ? (worker.ok ? `Heartbeat ${worker.workers[0]?.ageSeconds}s ago` : "No recent heartbeat — scheduled scans are delayed") : "Unknown"],
    ["Market data (Twelve Data)", providerConfigured("twelvedata"), providerConfigured("twelvedata") ? "Configured" : "Not configured"],
    ["Market data (Binance public)", providerConfigured("binance"), "Configured"],
    ["Payments (Paystack)", !!env("PAYSTACK_SECRET_KEY"), env("PAYSTACK_SECRET_KEY") ? "Configured" : "Not configured"]
  ];
  return (
    <PublicShell>
      <div className="pub-wrap">
        <h1>System status</h1>
        {notices.map((n) => <div key={n.id} className={`banner ${n.severity === "info" ? "info" : n.severity === "incident" ? "incident" : ""}`}><strong>{n.title}</strong> · {when(n.created_at)}<br />{n.body}</div>)}
        <div className="panel">{rows.map(([n, ok, d]) => <div className="status-row" key={n}><span>{n}</span><span className={`badge ${ok === true ? "ok" : ok === false ? "bad" : "warn"}`}>{d}</span></div>)}</div>
        <p className="muted small">“Configured” means the server has credentials; it is not a live check of the provider.</p>
      </div>
    </PublicShell>
  );
}
