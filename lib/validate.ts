/** Small server-side validation helpers (no external dependency). */
export class ValidationError extends Error {
  status = 400;
}

export function fail(message: string): never {
  throw new ValidationError(message);
}

export function str(v: unknown, name: string, min = 1, max = 200): string {
  if (typeof v !== "string") fail(`${name} must be text`);
  const t = v.trim();
  if (t.length < min || t.length > max) fail(`${name} must be ${min}-${max} characters`);
  return t;
}

export function email(v: unknown): string {
  const e = str(v, "Email", 5, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) fail("Enter a valid email address");
  return e;
}

export function password(v: unknown): string {
  if (typeof v !== "string") fail("Password is required");
  if (v.length < 10) fail("Password must be at least 10 characters");
  if (v.length > 200) fail("Password is too long");
  if (!/[a-zA-Z]/.test(v) || !/[0-9]/.test(v)) fail("Password needs letters and at least one number");
  return v;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) fail(`${name} is not a valid option`);
  return v as T;
}

export function intRange(v: unknown, name: string, min: number, max: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) fail(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}

export function numRange(v: unknown, name: string, min: number, max: number): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) fail(`${name} must be a number from ${min} to ${max}`);
  return n;
}

export function stringArray(v: unknown, name: string, maxItems: number, allowed?: readonly string[]): string[] {
  if (!Array.isArray(v) || v.length === 0) fail(`Choose at least one ${name}`);
  if (v.length > maxItems) fail(`Too many ${name} selected (max ${maxItems})`);
  const out = [...new Set(v.map((x) => (typeof x === "string" ? x.trim() : "")))];
  for (const x of out) {
    if (!x || x.length > 40) fail(`Invalid ${name}`);
    if (allowed && !allowed.includes(x)) fail(`${x} is not an allowed ${name}`);
  }
  return out;
}
