import { DashShell } from "../../../components/DashShell";
import { Learn } from "../../../components/Learn";
import { pageUser } from "../../../lib/pageAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Learn" };

export default async function Page() {
  const user = await pageUser();
  return <DashShell user={user} active="/dashboard/learn" title="Learn and quiz"><Learn /></DashShell>;
}
