import { env } from "./config";

/**
 * Plain-language explanation of an analysis that was already computed by deterministic code.
 * Groq never produces prices, entries or signals. Returns null if Groq is unavailable.
 */
export async function explainAnalysis(facts: Record<string, unknown>, language = "English"): Promise<string | null> {
  const key = env("GROQ_API_KEY");
  if (!key) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env("GROQ_MODEL") ?? "llama-3.3-70b-versatile",
        temperature: 0.2,
        max_tokens: 300,
        messages: [
          { role: "system", content: `Reply in ${language}. ` + "You explain the output of a rules-based market analysis tool in plain English for a retail trader. Use ONLY the facts and numbers in the JSON provided; never add prices, levels, predictions or new signals. Do not give financial advice or imply a guaranteed outcome. Maximum 4 short sentences. End by naming the main risk or what would invalidate the idea." },
          { role: "user", content: JSON.stringify(facts) }
        ]
      }),
      signal: ctl.signal
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = j.choices?.[0]?.message?.content?.trim();
    return text ? text.slice(0, 1200) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
