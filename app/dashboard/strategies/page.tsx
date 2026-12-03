import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { pageUser } from "../../../lib/pageAuth";
import { getEntitlement, listStrategies } from "../../../lib/entitlements";
import { STRATEGY_META } from "../../../lib/strategies/registry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Strategies" };

export default async function Strategies() {
  const user = await pageUser();
  const [ent, list] = await Promise.all([getEntitlement(user.id), listStrategies()]);
  return (
    <DashShell user={user} active="/dashboard/strategies" title="Strategy library">
      <div className="stack">
        {list.filter((s) => STRATEGY_META[s.slug]).map((s) => {
          const locked = s.min_rank > ent.rank, m = STRATEGY_META[s.slug];
          return (
            <div className="panel" key={s.slug} style={{ opacity: locked || !s.enabled ? 0.8 : 1 }}>
              <div className="row" style={{ margin: 0, justifyContent: "space-between" }}>
                <h2 style={{ margin: 0, fontSize: 16 }}>{s.name}</h2>
                {!s.enabled ? <span className="badge warn">Temporarily disabled</span> : locked ? <span className="badge warn">🔒 Requires {s.min_plan_code} plan</span> : <span className="badge ok">Included in your plan</span>}
              </div>
              <p className="muted">{s.description}</p>
              <details><summary>How it works and its settings</summary>
                <p className="small">{m.instructions}</p>
                <p className="small"><b>Data needed:</b> {m.requiredData}. <b>Entry zones:</b> {m.supportsZones ? "yes" : "no (uses the current price as a reference)"}.</p>
                <ul className="small">{m.options.map((o) => <li key={o.key}><b>{o.label}</b>: {o.help}</li>)}</ul>
              </details>
              {locked && <Link className="ghost-button" href="/pricing">Compare plans</Link>}
            </div>
          );
        })}
      </div>
    </DashShell>
  );
}
