"use client";
import { useState } from "react";
import { positionSize } from "../lib/risk";

export function RiskCalc() {
  const [v, setV] = useState({ balance: "", risk: "1", entry: "", stop: "" });
  const r = positionSize(Number(v.balance), Number(v.risk), Number(v.entry), Number(v.stop));
  const labels = { balance: "Account balance", risk: "Risk per trade (%)", entry: "Entry price", stop: "Stop price" };
  return (
    <div className="panel form">
      {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => <label className="field" key={k}><span>{labels[k]}</span><input inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}
      {r ? <><p>Possible loss at the stop: <strong>{r.riskAmount.toFixed(2)}</strong></p><p>Units: <strong>{r.units.toPrecision(6)}</strong></p><p>Position value: <strong>{r.positionValue.toFixed(2)}</strong></p>
        {r.exceedsBalance && <p className="msg err">This position is larger than your balance. Use less risk or do not take it.</p>}</> : <p className="muted">Fill in all four boxes.</p>}
      <p className="muted small">Assumes prices and balance are in the same currency (e.g. USDT pairs). Fees and slippage can make losses bigger.</p>
    </div>
  );
}
