import { queryOne } from "./db";

/** Fixed-window rate limiter backed by the database (works across serverless instances). */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const row = await queryOne<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count)
     VALUES ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
     RETURNING count`,
    [key, windowSeconds]
  );
  return (row?.count ?? 1) <= limit;
}
