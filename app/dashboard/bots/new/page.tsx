import Link from "next/link";
import { DashShell } from "../../../../components/DashShell";
import { BotBuilder } from "../../../../components/BotBuilder";
import { pageUser } from "../../../../lib/pageAuth";
import { getEntitlement } from "../../../../lib/entitlements";
import { getBuilderProps } from "../../../../lib/builderProps";

export const dynamic = "force-dynamic";
export const metadata = { title: "New bot" };

export default async function NewBot() {
  const user = await pageUser();
  const ent = await getEntitlement(user.id);
  return (
    <DashShell user={user} active="/dashboard/bots/new" title="Create a bot">
      {!ent.limits ? <div className="panel"><p>You need an active subscription to create a bot.</p><Link className="primary-button" href="/pricing">See plans</Link></div> : <BotBuilder {...await getBuilderProps(ent, "wizard", user.id)} />}
    </DashShell>
  );
}
