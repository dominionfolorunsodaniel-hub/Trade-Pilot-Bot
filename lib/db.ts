import { neon } from "@neondatabase/serverless";

/**
 * Neon HTTP driver for server-side queries.
 * Never import this module into client components.
 */
export function getSql() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }
  return neon(connectionString);
}
