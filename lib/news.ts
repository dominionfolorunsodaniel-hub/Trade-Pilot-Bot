/** Economic-news warning. Needs NEWS_CALENDAR_URL returning [{ title, country, date, impact }]. */
import { env } from "./config";

export type NewsEvent = { title: string; country: string; date: string; impact: string };

export function upcoming(events: NewsEvent[], symbol: string, now = Date.now(), hours = 4): NewsEvent[] {
  const s = symbol.toUpperCase().replace("/", "");
  const currencies = [s.slice(0, 3), s.slice(3, 6)].map((c) => (c === "USD" || s.endsWith("USDT") ? "USD" : c));
  return events.filter((e) => {
    const t = Date.parse(e.date);
    return String(e.impact).toLowerCase() === "high" && currencies.includes(e.country) && t > now - 30 * 60_000 && t < now + hours * 3600_000;
  });
}

let cache: { at: number; events: NewsEvent[] } | null = null;

/** status "off" or "unavailable" must never be read as "no news". */
export async function newsFor(symbol: string): Promise<{ status: "off" | "unavailable" | "ok"; events: NewsEvent[]; text: string }> {
  const url = env("NEWS_CALENDAR_URL");
  if (!url) return { status: "off", events: [], text: "News check is not set up. Check an economic calendar yourself." };
  try {
    if (!cache || Date.now() - cache.at > 3600_000) {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !Array.isArray(json) || !json.every((e) => e && typeof e.date === "string" && typeof e.country === "string")) throw new Error("bad feed");
      cache = { at: Date.now(), events: json };
    }
    const events = upcoming(cache.events, symbol);
    return { status: "ok", events, text: events.length ? `⚠️ High-impact news near ${symbol}: ${events.map((e) => `${e.country} ${e.title}`).join("; ")}. Suggested: WAIT.` : "No high-impact news found in the next 4 hours. Unexpected news can still happen." };
  } catch {
    return { status: "unavailable", events: [], text: "News could not be checked right now. Check an economic calendar yourself." };
  }
}
