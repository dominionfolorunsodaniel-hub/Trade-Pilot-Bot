import Link from "next/link";
import { PublicShell } from "../../components/PublicShell";
import { CandleChart } from "../../components/CandleChart";

export const metadata = { title: "Demo" };
export const dynamic = "force-dynamic";

const candles = Array.from({ length: 60 }, (_, i) => { const o = 100 + Math.sin(i / 6) * 4 + i * 0.1, c = 100 + Math.sin((i + 1) / 6) * 4 + (i + 1) * 0.1; return { t: i, o, c, h: Math.max(o, c) + 0.7, l: Math.min(o, c) - 0.7 }; });

export default function Demo() {
  return (
    <PublicShell>
      <div style={{ maxWidth: 760, margin: "24px auto", padding: "0 16px" }}>
        <div className="banner">SAMPLE DATA ONLY. These prices are made up to show how the screen works. They are not a market or a result.</div>
        <div className="panel"><h1>Example chart</h1><CandleChart candles={candles} levels={[{ label: "Entry", price: 106, color: "#e8c878" }, { label: "Stop", price: 102, color: "#ff6d7d" }, { label: "Target", price: 114, color: "#45d6a0" }]} />
          <p>Gold is the entry area, red is where the idea is wrong, green is the target. Price may never reach the target.</p><Link className="primary-button" href="/register">Create account</Link></div>
      </div>
    </PublicShell>
  );
}
