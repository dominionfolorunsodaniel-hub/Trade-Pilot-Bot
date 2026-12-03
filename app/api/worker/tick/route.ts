import { NextRequest, NextResponse, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runTick } from "../../../../lib/tick";
import { env } from "../../../../lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called every minute by an external scheduler with header "Authorization: Bearer <CRON_SECRET>". */
export async function GET(req: NextRequest) {
  const secret = env("CRON_SECRET");
  if (!secret || secret.length < 24) return NextResponse.json({ ok: false, error: "Scheduler is not configured" }, { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ ok: false, error: "Not allowed" }, { status: 401 });
  }
  // Reply at once (schedulers time out quickly) and do the scanning afterwards.
  after(async () => {
    try { await runTick(); } catch (e) { console.error("tick failed:", e instanceof Error ? e.message : "unknown"); }
  });
  return NextResponse.json({ ok: true, started: true }, { status: 202 });
}
