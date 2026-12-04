"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function TwoFactor({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [backup, setBackup] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(action: "start" | "enable" | "disable") {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/settings/2fa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, password, code }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErr(j.error ?? "Request failed");
      else {
        if (action === "start") setSetup(j);
        if (action === "enable") { setBackup(j.backupCodes); setSetup(null); }
        if (action === "disable") router.refresh();
        setCode("");
      }
    } catch { setErr("Network error"); }
    setBusy(false);
  }

  const input = (label: string, value: string, set: (v: string) => void, type = "text") => (
    <label className="field"><span>{label}</span><input type={type} value={value} onChange={(e) => set(e.target.value)} /></label>
  );

  if (backup) return (
    <div className="form"><p className="msg ok">Two-step verification is on.</p>
      <p>Save these backup codes somewhere private. Each works once, and they are shown only now. If you lose your phone you need one to sign in.</p>
      <pre>{backup.join("\n")}</pre>
      <button className="primary-button" type="button" onClick={() => { setBackup(null); setPassword(""); router.refresh(); }}>I saved them</button></div>
  );
  return (
    <div className="form">
      <p className="muted small">{enabled ? "ON. To turn it off, enter your password and a current code." : "OFF. Add a second lock using an authenticator app such as Google Authenticator."}</p>
      {!setup && input("Password", password, setPassword, "password")}
      {enabled && input("6-digit or backup code", code, setCode)}
      {setup && <>
        <p>1. In your authenticator app choose “Enter a setup key” and type this key, or <a href={setup.uri}><u>tap here to open the app</u></a>:</p>
        <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{setup.secret}</pre>
        <p>2. Type the 6-digit code the app shows.</p>
        {input("6-digit code", code, setCode)}
      </>}
      <button className="primary-button" type="button" disabled={busy} onClick={() => send(enabled ? "disable" : setup ? "enable" : "start")}>{busy ? "Please wait…" : enabled ? "Turn off" : setup ? "Confirm and turn on" : "Set up 2-step verification"}</button>
      {err && <p className="msg err">{err}</p>}
    </div>
  );
}
