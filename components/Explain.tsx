"use client";
import { useState } from "react";

export function Explain({ analysisId }: { analysisId: number }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const res = await fetch("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ analysisId }) });
      const j = await res.json().catch(() => ({}));
      setText(res.ok ? j.answer : j.error ?? "Request failed");
    } catch { setText("Network error"); }
    setBusy(false);
  }
  return <div><button type="button" className="ghost-button" disabled={busy} onClick={go}>{busy ? "Thinking…" : "Explain this with AI"}</button>{text && <p style={{ whiteSpace: "pre-wrap" }}>{text}</p>}</div>;
}
