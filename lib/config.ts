/** Reads required environment variables lazily with clear error messages (no secrets in errors). */
export function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`${name} is not configured`);
  return v;
}

export function appUrl(): string {
  return (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
}
