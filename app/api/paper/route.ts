import { route } from "../../../lib/http";
import { query, queryOne } from "../../../lib/db";
import { HttpError } from "../../../lib/auth";
import { intRange } from "../../../lib/validate";
import type { Setup } from "../../../lib/strategies/types";

export const runtime = "nodejs";

export const POST = route({ auth: "user", limit: { name: "paper", max: 60, seconds: 3600 } }, async ({ user, body }) => {
  const id = intRange(body.analysisId, "Setup", 1, Number.MAX_SAFE_INTEGER);
  const a = await queryOne<{ symbol: string; timeframe: string; provider: string; result: { setup?: Setup } }>(
    "SELECT a.symbol, a.timeframe, b.provider, a.result FROM analyses a JOIN bot_profiles b ON b.id=a.bot_id WHERE a.id=$1 AND a.user_id=$2 AND a.outcome='setup' AND a.created_at > NOW() - INTERVAL '2 hours'", [id, user!.id]);
  const s = a?.result.setup;
  if (!a || !s) throw new HttpError(404, "That setup is too old or not found. Practise a newer one.");
  const entry = (s.entryLow + s.entryHigh) / 2;
  await query("INSERT INTO paper_trades (user_id, analysis_id, provider, symbol, timeframe, direction, entry, stop, target) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id, analysis_id) DO NOTHING RETURNING id",
    [user!.id, id, a.provider, a.symbol, a.timeframe, s.direction, entry, s.stop, s.targets[0]]);
  return { message: "Added to paper trading. No real money is used." };
});
