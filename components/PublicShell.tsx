import Link from "next/link";
import { ChartCandlestick } from "lucide-react";
import { currentUser } from "../lib/http";
import { queryOne } from "../lib/db";

async function supportEmail(): Promise<string> {
  try { return (await queryOne<{ value: string }>("SELECT value FROM app_config WHERE key='support_email'"))?.value ?? "support@example.com"; } catch { return "support@example.com"; }
}

export async function PublicShell({ children }: { children: React.ReactNode }) {
  const user = await currentUser().catch(() => null);
  const email = await supportEmail();
  return (
    <>
      <header className="pub-header">
        <Link className="brand" href="/" style={{ padding: 0 }}><span className="brand-mark"><ChartCandlestick size={22} /></span><span>TRADE PILOT <b>BOT</b></span></Link>
        <nav className="pub-nav">
          <Link href="/demo">Demo</Link><Link href="/pricing">Pricing</Link><Link href="/status">System status</Link><Link href="/legal/risk">Risk</Link>
          {user ? <Link className="primary-button" href="/dashboard">Open dashboard</Link> : <><Link href="/login">Sign in</Link><Link className="primary-button" href="/register">Create account</Link></>}
        </nav>
      </header>
      {children}
      <footer className="pub-footer">
        <div><Link href="/legal/terms">Terms</Link><Link href="/legal/privacy">Privacy</Link><Link href="/legal/risk">Risk disclosure</Link><Link href="/status">Status</Link><a href={`mailto:${email}`}>Support: {email}</a></div>
        <div>Trade Pilot Bot provides rules-based market analysis for education and information. It does not place trades, manage money or give financial advice. Trading carries a high risk of loss and no result is guaranteed.</div>
      </footer>
    </>
  );
}
