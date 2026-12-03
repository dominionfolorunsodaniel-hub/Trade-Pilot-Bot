import { notFound } from "next/navigation";
import { PublicShell } from "../../../components/PublicShell";

const DOCS: Record<string, { title: string; body: string[] }> = {
  risk: { title: "Risk disclosure", body: [
    "Trading foreign exchange, metals, crypto-assets and other leveraged products carries a high level of risk and may not be suitable for everyone. You can lose some or all of your money.",
    "Trade Pilot Bot is a rules-based analysis tool. Setups are possibilities, not predictions. A higher score means more of a strategy's rules were met; it is not a probability of winning.",
    "Backtests use historical data, exclude spread, commission, swap and slippage, and do not predict future results. Small sample sizes can be misleading.",
    "Trade Pilot Bot does not place trades, hold funds or give personal financial advice. You are solely responsible for your trading decisions. Never risk money you cannot afford to lose."
  ] },
  terms: { title: "Terms of service (placeholder)", body: [
    "PLACEHOLDER: these terms must be written or reviewed by a qualified lawyer before the service is offered to the public.",
    "Topics to cover: acceptable use, subscription and cancellation terms, refunds, limitation of liability, service availability, termination, governing law."
  ] },
  privacy: { title: "Privacy policy (placeholder)", body: [
    "PLACEHOLDER: this policy must be written or reviewed by a qualified professional before launch, including NDPA (Nigeria Data Protection Act) obligations.",
    "Topics to cover: what is collected (email, name, bot settings, billing references), why, retention, processors (hosting, database, email, payments, AI provider), user rights, contact details."
  ] }
};

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = DOCS[doc];
  if (!d) notFound();
  return <PublicShell><div className="pub-wrap"><h1>{d.title}</h1>{d.body.map((p) => <p key={p} className="lead">{p}</p>)}</div></PublicShell>;
}
