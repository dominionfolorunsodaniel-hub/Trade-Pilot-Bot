import { env } from "./config";
import { HttpError } from "./auth";

/** Answers questions about testing the bot. */
export async function askAboutTesting(question: string, language = "English"): Promise<string> {
  const key = env("GROQ_API_KEY");
  if (!key) throw new HttpError(503, "The assistant is not set up yet.");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env("GROQ_MODEL") ?? "llama-3.3-70b-versatile", temperature: 0.3, max_tokens: 700,
      messages: [
        { role: "system", content: `You are a patient trading mentor for beginners using Trade Pilot Bot. Help with: backtests, paper practice, Binance testnet, reading charts and results, and risk. Answer in simple ${language}. Never promise profit, never give buy or sell calls, never ask for passwords or API keys. If you do not know how this app does something, say so.` },
        { role: "user", content: question }
      ]
    }),
    signal: AbortSignal.timeout(20000)
  }).catch(() => null);
  if (res?.status === 429) throw new HttpError(429, "The AI is busy right now. Please try again in a minute.");
  if (!res?.ok) throw new HttpError(502, "The AI could not answer. Please try again.");
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content?.trim() || "No answer came back. Please try again.";
}
