import { NextResponse } from "next/server";
import { queryOne } from "../../../lib/db";
import { providerConfigured } from "../../../lib/market";
import { env } from "../../../lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Website health. Reports configuration PRESENCE only, never values. */
export async function GET() {
  let database = "ok";
  try { await queryOne("SELECT 1 AS ok"); } catch { database = "error"; }
  const body = {
    status: database === "ok" ? "ok" : "degraded",
    app: "Trade Pilot Bot",
    database,
    marketData: { twelvedata: providerConfigured("twelvedata"), binance: providerConfigured("binance") },
    ai: !!env("GROQ_API_KEY"),
    payments: !!env("PAYSTACK_SECRET_KEY"),
    email: !!(env("RESEND_API_KEY") && env("EMAIL_FROM")),
    timestamp: new Date().toISOString()
  };
  return NextResponse.json(body, { status: database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
