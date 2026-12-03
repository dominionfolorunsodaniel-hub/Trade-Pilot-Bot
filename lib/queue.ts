import { query, queryOne } from "./db";

export type Job = { id: string; kind: string; payload: Record<string, unknown>; attempts: number; max_attempts: number };

/** Adds a job. If a queued/running job with the same dedupeKey exists, nothing is added (returns false). */
export async function enqueue(kind: string, payload: Record<string, unknown>, opts: { dedupeKey?: string; priority?: number; runAt?: Date; maxAttempts?: number } = {}): Promise<boolean> {
  const rows = await query(
    `INSERT INTO jobs (kind, payload, dedupe_key, priority, run_at, max_attempts)
     VALUES ($1, $2::jsonb, $3, $4, COALESCE($5::timestamptz, NOW()), $6)
     ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued','running') DO NOTHING
     RETURNING id`,
    [kind, JSON.stringify(payload), opts.dedupeKey ?? null, opts.priority ?? 0, opts.runAt?.toISOString() ?? null, opts.maxAttempts ?? 3]
  );
  return rows.length > 0;
}

/** Atomically claims the next due job (FOR UPDATE SKIP LOCKED: safe with several workers). */
export async function claimJob(workerId: string): Promise<Job | null> {
  return queryOne<Job>(
    `UPDATE jobs SET status = 'running', locked_by = $1, locked_at = NOW(), attempts = attempts + 1
      WHERE id = (SELECT id FROM jobs WHERE status = 'queued' AND run_at <= NOW()
                   ORDER BY priority DESC, run_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id::text, kind, payload, attempts, max_attempts`,
    [workerId]
  );
}

export async function completeJob(id: string): Promise<void> {
  await query("UPDATE jobs SET status = 'done', finished_at = NOW(), locked_by = NULL, locked_at = NULL WHERE id = $1::bigint RETURNING id", [id]);
}

/** Retry with exponential backoff (30s, 2m, 8m, ...) until max_attempts, then mark dead. */
export async function failJob(id: string, error: string): Promise<"retry" | "dead"> {
  const row = await queryOne<{ status: string }>(
    `UPDATE jobs SET last_error = $2,
            status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
            run_at = CASE WHEN attempts >= max_attempts THEN run_at ELSE NOW() + (30 * power(4, attempts - 1)) * INTERVAL '1 second' END,
            finished_at = CASE WHEN attempts >= max_attempts THEN NOW() ELSE NULL END,
            locked_by = NULL, locked_at = NULL
      WHERE id = $1::bigint RETURNING status`,
    [id, error.slice(0, 500)]
  );
  return row?.status === "dead" ? "dead" : "retry";
}

/** Jobs locked by a worker that died are returned to the queue. */
export async function recoverStaleJobs(staleMinutes = 5): Promise<number> {
  const rows = await query(
    `UPDATE jobs SET status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
            last_error = 'Worker stopped before finishing (lock expired)', locked_by = NULL, locked_at = NULL
      WHERE status = 'running' AND locked_at < NOW() - ($1 * INTERVAL '1 minute') RETURNING id`,
    [staleMinutes]
  );
  return rows.length;
}

export async function heartbeat(workerId: string, info: Record<string, unknown>): Promise<void> {
  await query(
    `INSERT INTO worker_heartbeats (worker_id, last_seen, info) VALUES ($1, NOW(), $2::jsonb)
     ON CONFLICT (worker_id) DO UPDATE SET last_seen = NOW(), info = $2::jsonb RETURNING worker_id`,
    [workerId, JSON.stringify(info)]
  );
}

export async function queueStats(): Promise<{ queued: number; running: number; dead: number; failed24h: number }> {
  const r = await queryOne<{ queued: string; running: string; dead: string; failed24h: string }>(
    `SELECT COUNT(*) FILTER (WHERE status='queued')::text AS queued,
            COUNT(*) FILTER (WHERE status='running')::text AS running,
            COUNT(*) FILTER (WHERE status='dead' AND finished_at > NOW() - INTERVAL '24 hours')::text AS dead,
            COUNT(*) FILTER (WHERE last_error IS NOT NULL AND created_at > NOW() - INTERVAL '24 hours')::text AS failed24h
       FROM jobs`
  );
  return { queued: Number(r?.queued ?? 0), running: Number(r?.running ?? 0), dead: Number(r?.dead ?? 0), failed24h: Number(r?.failed24h ?? 0) };
}

export type WorkerHealth = { ok: boolean; workers: { workerId: string; lastSeen: string; ageSeconds: number }[]; staleAfterSeconds: number };

export async function workerHealth(staleAfterSeconds = 90): Promise<WorkerHealth> {
  const rows = await query<{ worker_id: string; last_seen: string; age: number }>(
    "SELECT worker_id, last_seen, EXTRACT(EPOCH FROM (NOW() - last_seen))::float AS age FROM worker_heartbeats ORDER BY last_seen DESC LIMIT 10"
  );
  const workers = rows.map((r) => ({ workerId: r.worker_id, lastSeen: r.last_seen, ageSeconds: Math.round(Number(r.age)) }));
  return { ok: workers.some((w) => w.ageSeconds <= staleAfterSeconds), workers, staleAfterSeconds };
}
