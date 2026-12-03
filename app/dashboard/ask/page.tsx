import { DashShell } from "../../../components/DashShell";
import { AskChat } from "../../../components/AskChat";
import { pageUser } from "../../../lib/pageAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ask about testing" };

export default async function Ask() {
  const user = await pageUser();
  return <DashShell user={user} active="/dashboard/ask" title="Ask about testing"><p className="muted">Ask as many questions as you like. AI answers can be wrong, and are not financial advice. Never type passwords or keys here.</p><AskChat /></DashShell>;
}
