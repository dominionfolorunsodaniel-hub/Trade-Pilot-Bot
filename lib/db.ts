import { neon } from "@neondatabase/serverless";

/**
 * Neon HTTP driver for server-side queries (used by the website AND the worker).
 * Never import this module into client components.
 */
export function getSql() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }
  return neon(connectionString);
}

type Row = Record<string, unknown>;

type QueryFn = (text: string, params: unknown[]) => Promise<Row[]>;
let override: QueryFn | null = null;
/** Test hook only: lets the test-suite run the real SQL against a local Postgres. */
export function setQueryOverride(fn: QueryFn | null) {
  override = fn;
}

/** Parameterised query. Always pass user input through `params`, never string-concatenate. */
export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (override) return (await override(text, params)) as T[];
  const sql = getSql();
  const rows = await sql.query(text, params);
  return rows as unknown as T[];
}

export async function queryOne<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
