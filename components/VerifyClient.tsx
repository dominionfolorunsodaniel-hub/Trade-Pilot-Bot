"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

export function VerifyClient({ token }: { token?: string }) {
  const [state, setState] = useState<"working" | "ok" | "err">(token ? "working" : "err");
  const [msg, setMsg] = useState(token ? "" : "This link is missing its token.");
  useEffect(() => {
    if (!token) return;
    fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok && j.ok !== false) setState("ok"); else { setState("err"); setMsg(j.error ?? "Verification failed."); } })
      .catch(() => { setState("err"); setMsg("Network error."); });
  }, [token]);
  return (
    <div className="panel">
      <h1 style={{ font: "700 22px Manrope" }}>Email verification</h1>
      {state === "working" && <p>Verifying…</p>}
      {state === "ok" && <p className="msg ok">Your email is verified. <Link href="/dashboard"><u>Go to your dashboard</u></Link></p>}
      {state === "err" && <p className="msg err">{msg} Sign in and use “Resend verification email” to get a new link.</p>}
    </div>
  );
}
