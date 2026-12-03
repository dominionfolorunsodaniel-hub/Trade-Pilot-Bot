"use client";
import { useState } from "react";

export function Compare({ symbols, timeframes }: { symbols: string[]; timeframes: string[] }) {
  const [symbol, setSymbol] = useState(symbols[0] ?? "");
  const [timeframe, setTf] = useState(timeframes.includes("1h") ? "1h" : timeframes[0] ?? "");
  const [out, setOut] = useState<{ suggestion: string; rows: { name: string; trades: number; winRate: number | null; totalR: number; maxDrawdownR: number }[] } | null>(null);
  const [msg, setMsg] = useState("");
  async function run() {
    setMsg("Testing… this can take a little while."); setOut(null);
    try {
      const res = await fetch("/api/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, timeframe }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setMsg(j.error ?? "Request failed"); else { setOut(j); setMsg(""); }
    } catch { setMsg("Network error"); }
  }
  return (<>
    <div className="panel form">
      <label className="field"><span>Market</span><select value={symbol} onChange={(e) => setSymbol(e.target.value)}>{symbols.map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="field"><span>Timeframe (suggested: 1h)</span><select value={timeframe} onChange={(e) => setTf(e.target.value)}>{timeframes.map((s) => <option key={s}>{s}</option>)}</select></label>
      <button className="primary-button" type="button" onClick={run}>Compare strategies</button>{msg && <p>{msg}</p>}
    </div>
    {out && <><div className="panel mt"><strong>{out.suggestion}</strong><p className="muted small">Past results with an estimated 0.1 R cost per trade. They do not predict the future.</p></div>
      <div className="table-wrap mt"><table><thead><tr><th>Strategy</th><th>Trades</th><th>Win %</th><th>Total R</th><th>Worst drop</th></tr></thead><tbody>{out.rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.trades}</td><td>{r.winRate ?? "—"}</td><td>{r.totalR}</td><td>{r.maxDrawdownR}</td></tr>)}</tbody></table></div></>}
  </>);
}
