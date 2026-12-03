import Link from "next/link";
import { DashShell, items } from "../../../components/DashShell";
import { ThemeToggle } from "../../../components/ThemeToggle";
import { pageUser } from "../../../lib/pageAuth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Menu" };

export default async function More() {
  const user = await pageUser();
  return <DashShell user={user} active="/dashboard/more" title="All sections"><div className="grid2">{items.filter((i) => i.href !== "/dashboard/more").map((i) => <Link key={i.href} className="panel" href={i.href}><strong>{i.label}</strong></Link>)}</div><p className="mt"><ThemeToggle /></p></DashShell>;
}
