import { DashShell } from "../../../components/DashShell";
import { RiskCalc } from "../../../components/RiskCalc";
import { pageUser } from "../../../lib/pageAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Risk calculator" };

export default async function Risk() {
  const user = await pageUser();
  return <DashShell user={user} active="/dashboard/risk" title="Risk calculator"><RiskCalc /></DashShell>;
}
