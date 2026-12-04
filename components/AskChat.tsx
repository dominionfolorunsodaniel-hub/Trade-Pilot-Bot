"use client";
import { useState } from "react";
import { LANGUAGES } from "../lib/languages";

export function AskChat() {
  const [q, setQ] = useState("");
  const [language, setLanguage] = useState("English");
  const [log, setLog] = useState<{ q: string; a: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function ask(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, language }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErr(j.error ?? "Request failed"); else { setLog((l) => [...l, { q, a: j.answer }]); setQ(""); }
    } catch { setErr("Network error"); }
    setBusy(false);
  }
  return (
    <div className="stack">
      {log.map((m, i) => <div className="panel" key={i}><p><strong>You:</strong> {m.q}</p><p style={{ whiteSpace: "pre-wrap" }}>{m.a}</p></div>)}
      <form className="form panel" onSubmit={ask}>
        <label className="field"><span>Answer language</span><select value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="field"><span>Your question about testing</span><textarea rows={3} required value={q} onChange={(e) => setQ(e.target.value)} placeholder="How do I test my bot on Binance testnet?" /></label>
        <button className="primary-button" disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
        {err && <p className="msg err">{err}</p>}
      </form>
    </div>
  );
}
