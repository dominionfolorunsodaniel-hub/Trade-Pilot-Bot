import { NextResponse } from "next/server";
import { queryOne } from "../../../lib/db";
import { providerConfigured } from "../../../lib/market";
import { env } from "../../../lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Migration files that still need to be run, or null if the check itself failed. */
async function findMissingMigrations(): Promise<string[] | null> {
  try {
    const r = await queryOne<{ core: boolean; broker: boolean; auto: boolean }>(
      `SELECT
         (to_regclass('app_users') IS NOT NULL AND to_regclass('sessions') IS NOT NULL
           AND to_regclass('rate_limits') IS NOT NULL) AS core,
         (to_regclass('broker_connections') IS NOT NULL AND to_regclass('orders') IS NOT NULL) AS broker,
         EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema = current_schema() AND table_name = 'bot_profiles' AND column_name = 'auto_map') AS auto`
    );
    if (!r) return null;
    return [
      !r.core && "002_saas_core.sql",
      !r.broker && "003_broker_execution.sql",
      !r.auto && "004_auto_strategy.sql"
    ].filter((x): x is string => !!x);
  } catch {
    return null;
  }
}

/** Website health. Reports configuration PRESENCE only, never values. */
export async function GET() {
  let database = "ok";
  try { await queryOne("SELECT 1 AS ok"); } catch { database = "error"; }
  const missingMigrations = database === "ok" ? await findMissingMigrations() : null;
  const healthy = database === "ok" && missingMigrations?.length === 0;
  const body = {
    status: healthy ? "ok" : "degraded",
    app: "Trade Pilot Bot",
    database,
    missingMigrations, // [] = all applied; null = could not check
    marketData: { twelvedata: providerConfigured("twelvedata"), binance: providerConfigured("binance") },
    ai: !!env("GROQ_API_KEY"),
    payments: !!env("PAYSTACK_SECRET_KEY"),
    email: !!(env("RESEND_API_KEY") && env("EMAIL_FROM")),
    timestamp: new Date().toISOString()
  };
  return NextResponse.json(body, { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
