/**
 * One short, ALERTS-ONLY worker pass, so bots can scan without a separate worker host.
 * It only claims "scan_bot" jobs: it never places or syncs orders.
 */
import { query, queryOne } from "./db";
import { enqueue, completeJob, failJob, recoverStaleJobs, heartbeat, type Job } from "./queue";
import { scanBot } from "./analysis";
import { sendWeeklyReports } from "./weekly";

const WORKER_ID = "web-tick";

export async function runTick(budgetMs = 25_000, scan: (botId: string) => Promise<unknown> = scanBot): Promise<{ processed: number; failed: number }> {
  const started = Date.now();
  let processed = 0, failed = 0;
  await heartbeat(WORKER_ID, { mode: "alerts-only" });
  await recoverStaleJobs(5);

  const due = await query<{ id: string }>(
    "SELECT id::text FROM bot_profiles WHERE status = 'running' AND (next_scan_at IS NULL OR next_scan_at <= NOW()) LIMIT 50"
  );
  for (const b of due) await enqueue("scan_bot", { botId: b.id }, { dedupeKey: `scan:${b.id}` });

  while (Date.now() - started < budgetMs) {
    const job = await queryOne<Job>(
      `UPDATE jobs SET status = 'running', locked_by = $1, locked_at = NOW(), attempts = attempts + 1
        WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND kind = 'scan_bot' AND run_at <= NOW()
                     ORDER BY priority DESC, run_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id::text, kind, payload, attempts, max_attempts`,
      [WORKER_ID]
    );
    if (!job) break;
    const botId = String(job.payload.botId);
    try {
      await scan(botId);
      await completeJob(job.id);
      processed++;
    } catch (e) {
      failed++;
      const outcome = await failJob(job.id, e instanceof Error ? e.message : "error");
      if (outcome === "dead") {
        await query("UPDATE bot_profiles SET next_scan_at = NOW() + (scan_minutes * INTERVAL '1 minute') WHERE id = $1::uuid RETURNING id", [botId]);
      }
    }
  }
  if (Date.now() - started < budgetMs) await sendWeeklyReports().catch((e) => console.error("weekly report failed:", e instanceof Error ? e.message : "unknown"));
  return { processed, failed };
}
