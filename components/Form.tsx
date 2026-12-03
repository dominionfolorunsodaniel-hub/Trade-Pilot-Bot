"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type Field = {
  name: string; label: string; type?: "text" | "email" | "password" | "number" | "textarea" | "select" | "checkbox" | "hidden";
  options?: { value: string; label: string }[]; defaultValue?: string | number | boolean; placeholder?: string; required?: boolean; help?: string;
};

type Props = {
  endpoint: string; method?: string; fields: Field[]; submit: string; extra?: Record<string, unknown>;
  redirect?: string; compact?: boolean; resetOnSuccess?: boolean;
};

/** Generic JSON form: posts to our own API (same origin) and shows the server's message. */
export function JsonForm({ endpoint, method = "POST", fields, submit, extra, redirect, compact, resetOnSuccess }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const form = e.currentTarget;
    const data: Record<string, unknown> = { ...extra };
    for (const f of fields) {
      const el = form.elements.namedItem(f.name) as HTMLInputElement | null;
      if (!el) continue;
      data[f.name] = f.type === "checkbox" ? el.checked : el.value;
    }
    try {
      const res = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) { setMsg({ ok: false, text: json.error ?? "Request failed" }); }
      else {
        if (resetOnSuccess) form.reset();
        if (redirect) { router.push(redirect); router.refresh(); return; }
        setMsg({ ok: true, text: json.message ?? "Saved." }); router.refresh();
      }
    } catch { setMsg({ ok: false, text: "Network error. Check your connection and try again." }); }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className={compact ? "form compact" : "form"}>
      {fields.map((f) => f.type === "hidden" ? <input key={f.name} type="hidden" name={f.name} defaultValue={String(f.defaultValue ?? "")} /> : (
        <label key={f.name} className={f.type === "checkbox" ? "field check" : "field"}>
          <span>{f.label}</span>
          {f.type === "select" ? (
            <select name={f.name} defaultValue={String(f.defaultValue ?? "")}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          ) : f.type === "textarea" ? (
            <textarea name={f.name} rows={4} defaultValue={String(f.defaultValue ?? "")} placeholder={f.placeholder} required={f.required !== false} />
          ) : f.type === "checkbox" ? (
            <input type="checkbox" name={f.name} defaultChecked={!!f.defaultValue} />
          ) : (
            <input type={f.type ?? "text"} name={f.name} defaultValue={f.defaultValue === undefined ? undefined : String(f.defaultValue)} placeholder={f.placeholder} required={f.required !== false} autoComplete={f.type === "password" ? (f.name === "password" ? "current-password" : "new-password") : undefined} />
          )}
          {f.help && <small>{f.help}</small>}
        </label>
      ))}
      <button className="primary-button" disabled={busy} type="submit">{busy ? "Please wait…" : submit}</button>
      {msg && <p className={msg.ok ? "msg ok" : "msg err"} role="status">{msg.text}</p>}
    </form>
  );
}

export function ActionButton({ endpoint, body, label, confirm, redirect, danger, method = "POST" }: { endpoint: string; body?: Record<string, unknown>; label: string; confirm?: string; redirect?: string; danger?: boolean; method?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function go() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true); setErr(null);
    try {
      const res = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) { setErr(json.error ?? "Failed"); setBusy(false); return; }
      if (json.url) { window.location.href = json.url; return; }
      if (redirect) { router.push(redirect); }
      router.refresh();
    } catch { setErr("Network error"); }
    setBusy(false);
  }
  return (
    <span className="action">
      <button type="button" className={danger ? "ghost-button danger" : "ghost-button"} disabled={busy} onClick={go}>{busy ? "…" : label}</button>
      {err && <small className="msg err">{err}</small>}
    </span>
  );
}
