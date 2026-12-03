import { NextRequest, NextResponse } from "next/server";
import { verifyWebhookSignature } from "../../../../lib/paystack";
import { handlePaystackEvent } from "../../../../lib/billing";
import { env } from "../../../../lib/config";

export const runtime = "nodejs";

/** Public endpoint called by Paystack. Rejects anything without a valid HMAC-SHA512 signature of the raw body. */
export async function POST(req: NextRequest) {
  const secret = env("PAYSTACK_SECRET_KEY");
  if (!secret) return NextResponse.json({ ok: false }, { status: 503 });
  const raw = await req.text();
  if (raw.length > 200_000 || !verifyWebhookSignature(raw, req.headers.get("x-paystack-signature"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const r = await handlePaystackEvent(raw);
    return NextResponse.json({ ok: true, handled: r.handled });
  } catch (e) {
    console.error("webhook processing failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ ok: false }, { status: 500 }); // Paystack will retry
  }
}
