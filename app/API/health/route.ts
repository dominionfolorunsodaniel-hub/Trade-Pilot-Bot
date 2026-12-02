import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    app: "Trade Pilot Bot",
    mode: "early-access",
    marketData: "not-configured",
    chartAnalysis: "not-configured",
    timestamp: new Date().toISOString()
  });
}
