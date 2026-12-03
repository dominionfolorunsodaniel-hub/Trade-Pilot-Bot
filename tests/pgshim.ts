import { execFileSync } from "node:child_process";
import { setQueryOverride } from "../lib/db";

const PSQL = ["-h", "/tmp", "-p", "54329", "-U", "postgres", "-d", process.env.TP_TEST_DB ?? "tp", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"];

function lit(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (Array.isArray(v)) return `ARRAY[${v.map(lit).join(",")}]::text[]`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

function inline(text: string, params: unknown[]): string {
  return text.replace(/\$(\d+)/g, (_, n) => lit(params[Number(n) - 1]));
}

/** Test-only adapter: runs the app's real SQL against the local Postgres through psql. */
export function installPgShim() {
  setQueryOverride(async (text, params) => {
    const sql = inline(text, params).trim().replace(/;$/, "");
    let wrapped: string;
    if (/^(INSERT|UPDATE|DELETE)/i.test(sql)) {
      if (!/RETURNING/i.test(sql)) { execFileSync("psql", [...PSQL, "-c", sql], { encoding: "utf8" }); return []; }
      wrapped = `WITH q AS (${sql}) SELECT COALESCE(json_agg(q), '[]'::json) FROM q`;
    } else {
      wrapped = `SELECT COALESCE(json_agg(q), '[]'::json) FROM (${sql}) q`;
    }
    const out = execFileSync("psql", [...PSQL, "-c", wrapped], { encoding: "utf8" }).trim();
    return JSON.parse(out || "[]");
  });
}

export function sqlExec(sql: string) {
  return execFileSync("psql", [...PSQL, "-c", sql], { encoding: "utf8" }).trim();
}
