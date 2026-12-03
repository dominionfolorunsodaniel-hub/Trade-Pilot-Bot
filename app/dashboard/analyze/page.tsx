import Link from "next/link";
import { DashShell } from "../../../components/DashShell";
import { BotBuilder } from "../../../components/BotBuilder";
import { pageUser } from "../../../lib/pageAuth";
import { getEntitlement, backtestsToday } from "../../../lib/entitlements";
import { getBuilderProps } from "../../../lib/builderProps";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analyse & test" };

export default async function Analyze() {
  const user = await pageUser();
  const ent = await getEntitlement(user.id);
  const used = ent.limits ? await backtestsToday(user.id) : 0;
  return (
    <DashShell user={user} active="/dashboard/analyze" title="Analyse & backtest">
      {!ent.limits ? <div className="panel"><p>You need an active subscription to run analysis.</p><Link className="primary-button" href="/pricing">See plans</Link></div> : <>
        <p className="muted">Run one-off analysis or a backtest without creating a bot. Backtests today: {used} / {ent.limits.max_backtests_per_day}.</p>
        <BotBuilder {...await getBuilderProps(ent, "analyze")} />
      </>}
    </DashShell>
  );
}
