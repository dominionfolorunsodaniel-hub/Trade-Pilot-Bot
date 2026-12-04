"use client";
import { useState } from "react";
import { LANGUAGES } from "../lib/languages";

export function Explain({ analysisId }: { analysisId: number }) {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("English");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const res = await fetch("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ analysisId, language }) });
      const j = await res.json().catch(() => ({}));
      setText(res.ok ? j.answer : j.error ?? "Request failed");
    } catch { setText("Network error"); }
    setBusy(false);
  }
  return <div><select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select> <button type="button" className="ghost-button" disabled={busy} onClick={go}>{busy ? "Thinking…" : "Explain this with AI"}</button>{text && <p style={{ whiteSpace: "pre-wrap" }}>{text}</p>}</div>;
}
