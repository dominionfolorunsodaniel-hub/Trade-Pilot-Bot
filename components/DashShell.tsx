import Link from "next/link";
import { Activity, Bot, ChartCandlestick, CircleHelp, CreditCard, FlaskConical, LayoutDashboard, KeyRound, Library, LogOut, Plus, Settings, Shield } from "lucide-react";
import type { SessionUser } from "../lib/auth";
import { SUGGESTIONS } from "../lib/suggestions";
import { ThemeToggle } from "./ThemeToggle";
import { ActionButton } from "./Form";

export const items = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/bots", label: "My bots", icon: Bot },
  { href: "/dashboard/bots/new", label: "New bot", icon: Plus },
  { href: "/dashboard/live", label: "Live chart", icon: ChartCandlestick },
  { href: "/dashboard/anyapp", label: "Any trading app", icon: KeyRound },
  { href: "/dashboard/telegram", label: "Telegram bot", icon: Activity },
  { href: "/dashboard/best", label: "Best option", icon: Activity },
  { href: "/dashboard/history", label: "Signal history", icon: Library },
  { href: "/dashboard/journal", label: "Journal", icon: Library },
  { href: "/dashboard/check", label: "Market check", icon: Activity },
  { href: "/dashboard/paper", label: "Paper trading", icon: FlaskConical },
  { href: "/dashboard/performance", label: "Performance", icon: Activity },
  { href: "/dashboard/compare", label: "Compare strategies", icon: Library },
  { href: "/dashboard/learn", label: "Learn", icon: Library },
  { href: "/dashboard/more", label: "More", icon: LayoutDashboard },
  { href: "/dashboard/ask", label: "Ask about testing", icon: CircleHelp },
  { href: "/dashboard/risk", label: "Risk calculator", icon: Shield },
  { href: "/dashboard/analyze", label: "Analyse & test", icon: FlaskConical },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/strategies", label: "Strategies", icon: Library },
  { href: "/dashboard/connections", label: "Brokers", icon: KeyRound },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings }
];

export function DashShell({ user, active, title, children, admin }: { user: SessionUser; active: string; title: string; children: React.ReactNode; admin?: boolean }) {
  const nav = admin ? [{ href: "/admin", label: "Admin", icon: Shield }, { href: "/dashboard", label: "Customer view", icon: LayoutDashboard }] : [...items, ...(user.role === "admin" ? [{ href: "/admin", label: "Admin", icon: Shield }] : [])];
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/"><span className="brand-mark"><ChartCandlestick size={22} /></span><span>TRADE PILOT <b>BOT</b></span></Link>
        <div className="side-label">{admin ? "ADMIN" : "WORKSPACE"}</div>
        {nav.map((i) => { const I = i.icon; return <Link key={i.href} href={i.href} className={`nav-item ${active === i.href ? "active" : ""}`}><I size={18} /> {i.label}</Link>; })}
        <div className="side-bottom">
          <Link className="nav-item" href="/legal/risk"><CircleHelp size={18} /> Risk & help</Link>
          <div style={{ padding: "6px 12px" }}><ActionButton endpoint="/api/auth/logout" label="Sign out" redirect="/" /></div>
        </div>
      </aside>
      <section className="main-area">
        <header className="topbar">
          <div className="mobile-brand">TRADE PILOT <b>BOT</b></div>
          <div className="crumb">{admin ? "Admin" : "Workspace"} › <strong>{title}</strong></div>
          <div className="top-actions"><span className="muted small">{user.email}</span><ThemeToggle /><div className="avatar">{(user.display_name || user.email)[0].toUpperCase()}</div></div>
        </header>
        <div className="content">
          {!user.email_verified_at && !admin && <div className="banner">Your email is not verified yet. Verification is required to create bots, run analysis and subscribe. <ActionButton endpoint="/api/auth/resend" label="Resend verification email" /></div>}
          <h1 style={{ font: "700 24px Manrope", margin: "0 0 18px" }}>{title}</h1>
          {!admin && SUGGESTIONS[active] && <div className="suggest"><strong>💡 Suggested:</strong> {SUGGESTIONS[active]}</div>}
          {children}
        </div>
        <nav className="mobile-nav" aria-label="Main">
          {(admin ? nav.slice(0, 5) : nav.filter((i) => ["/dashboard", "/dashboard/live", "/dashboard/check", "/dashboard/paper", "/dashboard/more"].includes(i.href))).map((i) => { const I = i.icon; return <Link key={i.href} href={i.href} className={active === i.href ? "active" : ""}><I size={19} />{i.label.split(" ")[0]}</Link>; })}
          <ActionButton endpoint="/api/auth/logout" label="Out" redirect="/" />
        </nav>
        <footer style={{ padding: "20px 34px" }}>TRADE PILOT BOT · Analysis tool, not financial advice · No profit is guaranteed</footer>
      </section>
    </main>
  );
}
void LogOut;
