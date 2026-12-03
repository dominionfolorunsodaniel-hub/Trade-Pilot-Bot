import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { HttpError, SESSION_COOKIE, requireAdmin, requireUser, sameOriginOk, userFromToken, type SessionUser } from "./auth";
import { ValidationError } from "./validate";
import { EntitlementError } from "./entitlements";
import { rateLimit } from "./ratelimit";

export async function currentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return userFromToken(store.get(SESSION_COOKIE)?.value);
}

export const clientIp = (req: NextRequest) => (req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim().slice(0, 64);

type Ctx = { req: NextRequest; user: SessionUser | null; body: Record<string, unknown>; ip: string; params: Record<string, string> };
type Opts = { auth?: "none" | "user" | "admin"; verified?: boolean; limit?: { name: string; max: number; seconds: number } };

/**
 * Standard wrapper for API routes: same-origin check on mutations (CSRF), authentication/authorisation,
 * rate limiting, JSON parsing, and error mapping that never leaks internals.
 */
export function route(opts: Opts, fn: (c: Ctx) => Promise<unknown>) {
  return async (req: NextRequest, rc?: { params: Promise<Record<string, string>> }): Promise<NextResponse> => {
    try {
      const ip = clientIp(req);
      const mutating = req.method !== "GET" && req.method !== "HEAD";
      if (mutating && !sameOriginOk(req.headers.get("origin"), req.headers.get("referer"), req.headers.get("host"))) {
        throw new HttpError(403, "Cross-site request blocked");
      }
      if (opts.limit && !(await rateLimit(`${opts.limit.name}:${ip}`, opts.limit.max, opts.limit.seconds))) {
        throw new HttpError(429, "Too many requests. Please wait a bit and try again.");
      }
      let user: SessionUser | null = null;
      if (opts.auth === "user" || opts.auth === "admin") {
        user = await currentUser();
        user = opts.auth === "admin" ? requireAdmin(user) : requireUser(user);
        if (opts.verified && !user.email_verified_at) throw new HttpError(403, "Please verify your email address first.");
      }
      let body: Record<string, unknown> = {};
      if (mutating) {
        if (Number(req.headers.get("content-length") ?? 0) > 100_000) throw new HttpError(413, "Request too large");
        body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
        if (typeof body !== "object" || Array.isArray(body)) body = {};
      }
      const params = rc?.params ? await rc.params : {};
      const out = await fn({ req, user, body, ip, params });
      return out instanceof NextResponse ? out : NextResponse.json({ ok: true, ...(out as object) });
    } catch (e) {
      if (e instanceof HttpError || e instanceof ValidationError || e instanceof EntitlementError) {
        return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
      }
      console.error("API error:", e instanceof Error ? e.message : "unknown");
      return NextResponse.json({ ok: false, error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}
