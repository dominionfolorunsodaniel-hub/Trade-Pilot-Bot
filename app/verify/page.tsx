import { PublicShell } from "../../components/PublicShell";
import { VerifyClient } from "../../components/VerifyClient";

export const metadata = { title: "Verify email" };

export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <PublicShell><div className="auth-card"><VerifyClient token={token} /></div></PublicShell>;
}
