/**
 * Trade Pilot Bot worker — a long-running Node process (NOT run on Vercel).
 * Start with: npm run worker   (needs DATABASE_URL, market-data keys, optional GROQ_API_KEY)
 *
 *  - heartbeat every 15s  → /api/worker/health on the website reports it (UptimeRobot can watch that URL)
 *  - scheduler every 30s  → enqueues a scan job for each running bot that is due (dedupe keys prevent duplicates)
 *  - job loop             → claims jobs atomically, retries with backoff, marks dead after max attempts
 */
import { createServer } from "node:http";
import { hostname } from "node:os";
import { query } from "../lib/db";
import { enqueue, claimJob, completeJob, failJob, recoverStaleJobs, heartbeat } from "../lib/queue";
import { scanBot } from "../lib/analysis";
import { executeSetup, syncOpenOrders } from "../lib/execution";

const WORKER_ID = `${hostname()}-${process.pid}`;
const startedAt = Date.now();
let running = true;
let currentJob: string | null = null;
let processed = 0, failed = 0, lastError: string | null = null;

const log = (level: "info" | "warn" | "error", msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), level, worker: WORKER_ID, msg, ...extra }));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function beat() {
  try {
    await heartbeat(WORKER_ID, { uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), processed, failed, currentJob, lastError });
  } catch (e) {
    log("error", "heartbeat failed", { error: msgOf(e) });
  }
}

async function schedule() {
  try {
    await recoverStaleJobs(5);
    const due = await query<{ id: string; priority: string }>(
      `SELECT b.id, COALESCE((p.limits->>'priority')::int, 0)::text AS priority
         FROM bot_profiles b
         LEFT JOIN subscriptions s ON s.user_id = b.user_id AND s.current_period_end > NOW()
         LEFT JOIN plans p ON p.code = s.plan_code
        WHERE b.status = 'running' AND (b.next_scan_at IS NULL OR b.next_scan_at <= NOW())
        LIMIT 200`
    );
    for (const b of due) await enqueue("scan_bot", { botId: b.id }, { dedupeKey: `scan:${b.id}`, priority: Number(b.priority) });
    await enqueue("sync_orders", {}, { dedupeKey: "sync_orders", runAt: new Date(Date.now() + 120_000) });
    await enqueue("maintenance", {}, { dedupeKey: "maintenance", runAt: new Date(Date.now() + 3600_000) });
    if (due.length) log("info", "scheduled scans", { count: due.length });
  } catch (e) {
    log("error", "scheduler failed", { error: msgOf(e) });
  }
}

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

async function maintenance() {
  await query("DELETE FROM sessions WHERE expires_at < NOW() RETURNING id");
  await query("DELETE FROM email_tokens WHERE expires_at < NOW() - INTERVAL '7 days' RETURNING id");
  await query("DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '2 days' RETURNING key");
  await query("DELETE FROM jobs WHERE status = 'done' AND finished_at < NOW() - INTERVAL '7 days' RETURNING id");
  await query("DELETE FROM analyses WHERE outcome <> 'setup' AND created_at < NOW() - INTERVAL '30 days' RETURNING id");
  await query("DELETE FROM worker_heartbeats WHERE last_seen < NOW() - INTERVAL '1 day' RETURNING worker_id");
}

async function runJob(job: { id: string; kind: string; payload: Record<string, unknown> }) {
  switch (job.kind) {
    case "scan_bot": {
      const r = await scanBot(String(job.payload.botId));
      log("info", "bot scanned", { botId: job.payload.botId, ...r });
      return;
    }
    case "execute_setup": {
      const r = await executeSetup(String(job.payload.analysisId));
      log("info", "execution result", { analysisId: job.payload.analysisId, result: r });
      return;
    }
    case "sync_orders": {
      const n = await syncOpenOrders();
      if (n) log("info", "orders closed", { count: n });
      return;
    }
    case "maintenance":
      return maintenance();
    default:
      throw new Error(`Unknown job kind ${job.kind}`);
  }
}

async function loop() {
  while (running) {
    let job = null;
    try { job = await claimJob(WORKER_ID); } catch (e) { log("error", "claim failed", { error: msgOf(e) }); await sleep(5000); continue; }
    if (!job) { await sleep(2000); continue; }
    currentJob = `${job.kind}#${job.id}`;
    try {
      await runJob(job);
      await completeJob(job.id);
      processed++;
    } catch (e) {
      failed++; lastError = msgOf(e);
      const outcome = await failJob(job.id, msgOf(e)).catch(() => "retry" as const);
      log("error", "job failed", { job: currentJob, outcome, error: lastError });
      if (outcome === "dead" && job.kind === "scan_bot") {
        // do not hammer a broken bot: try again after its normal interval
        await query("UPDATE bot_profiles SET next_scan_at = NOW() + (scan_minutes * INTERVAL '1 minute') WHERE id = $1::uuid RETURNING id", [String(job.payload.botId)]).catch(() => undefined);
      }
    } finally {
      currentJob = null;
    }
  }
}

async function main() {
  log("info", "worker starting");
  const server = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, worker: WORKER_ID, processed, failed, currentJob }));
    } else { res.writeHead(404); res.end(); }
  });
  server.listen(Number(process.env.PORT ?? 8080));
  await beat();
  const hb = setInterval(beat, 15_000);
  await schedule();
  const sc = setInterval(schedule, 30_000);
  const stop = () => { log("info", "shutting down after current job"); running = false; };
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
  await loop();
  clearInterval(hb); clearInterval(sc); server.close();
  log("info", "worker stopped");
  process.exit(0);
}

main().catch((e) => { log("error", "fatal", { error: msgOf(e) }); process.exit(1); });
