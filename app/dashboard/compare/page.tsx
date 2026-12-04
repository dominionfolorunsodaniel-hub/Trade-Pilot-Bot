import { DashShell } from "../../../components/DashShell";
import { Compare } from "../../../components/Compare";
import { pageUser } from "../../../lib/pageAuth";
import { getEntitlement } from "../../../lib/entitlements";
import { query } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare strategies" };

export default async function Page() {
  const user = await pageUser();
  const ent = await getEntitlement(user.id);
  const symbols = await query<{ symbol: string }>("SELECT DISTINCT i.symbol FROM instruments i JOIN plans p ON p.code=i.min_plan_code WHERE i.enabled AND p.rank <= $1 ORDER BY i.symbol", [ent.rank]);
  return <DashShell user={user} active="/dashboard/compare" title="Compare strategies">{ent.limits ? <Compare symbols={symbols.map((s) => s.symbol)} timeframes={ent.limits.timeframes as string[]} /> : <div className="panel">You need an active subscription.</div>}</DashShell>;
}
