import { NextResponse } from "next/server";
import { workerHealth } from "../../../../lib/queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Point UptimeRobot here: 200 only while a worker heartbeat is fresh, 503 otherwise. */
export async function GET() {
  try {
    const h = await workerHealth(90);
    return NextResponse.json({ ok: h.ok, workers: h.workers.length, newestHeartbeatSecondsAgo: h.workers[0]?.ageSeconds ?? null }, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
