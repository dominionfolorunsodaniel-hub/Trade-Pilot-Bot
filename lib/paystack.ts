import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "./config";

const BASE = "https://api.paystack.co";

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${requireEnv("PAYSTACK_SECRET_KEY")}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || json.status === false) throw new Error(`Payment provider error (${res.status}): ${json.message ?? "request failed"}`);
  return json.data as T;
}

/** Webhook authenticity: HMAC-SHA512 of the RAW body keyed with your Paystack secret key. */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8"), b = Buffer.from(signatureHeader.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type VerifiedTransaction = {
  status: string; reference: string; amount: number; currency: string; paid_at?: string;
  customer?: { email?: string }; metadata?: Record<string, unknown> | string | null; plan?: { plan_code?: string } | null;
};

export const verifyTransaction = (reference: string) => call<VerifiedTransaction>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);

export const initializeTransaction = (p: { email: string; amountKobo: number; planCode: string; reference: string; callbackUrl: string; metadata: Record<string, unknown> }) =>
  call<{ authorization_url: string; reference: string }>("POST", "/transaction/initialize", {
    email: p.email, amount: p.amountKobo, plan: p.planCode, currency: "NGN", reference: p.reference, callback_url: p.callbackUrl, metadata: p.metadata
  });

export const createPlan = (p: { name: string; amountKobo: number }) =>
  call<{ plan_code: string }>("POST", "/plan", { name: `Trade Pilot ${p.name}`, interval: "monthly", amount: p.amountKobo, currency: "NGN" });

export const disableSubscription = (code: string, token: string) => call<unknown>("POST", "/subscription/disable", { code, token });

export const subscriptionManageLink = (code: string) => call<{ link: string }>("GET", `/subscription/${encodeURIComponent(code)}/manage/link`);
