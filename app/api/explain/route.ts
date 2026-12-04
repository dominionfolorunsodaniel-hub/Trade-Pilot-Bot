import { route } from "../../../lib/http";
import { queryOne } from "../../../lib/db";
import { asLanguage } from "../../../lib/languages";
import { explainAnalysis } from "../../../lib/groq";
import { HttpError } from "../../../lib/auth";
import { intRange } from "../../../lib/validate";

export const runtime = "nodejs";
export const maxDuration = 30;

export const POST = route({ auth: "user", limit: { name: "explain", max: 15, seconds: 60 } }, async ({ user, body }) => {
  const a = await queryOne<{ symbol: string; timeframe: string; outcome: string; result: Record<string, unknown> }>("SELECT symbol, timeframe, outcome, result FROM analyses WHERE id=$1 AND user_id=$2", [intRange(body.analysisId, "Analysis", 1, Number.MAX_SAFE_INTEGER), user!.id]);
  if (!a) throw new HttpError(404, "Analysis not found");
  const answer = await explainAnalysis({ symbol: a.symbol, timeframe: a.timeframe, outcome: a.outcome, ...a.result }, asLanguage(body.language));
  if (!answer) throw new HttpError(502, "The AI could not explain this right now. Try again shortly.");
  return { answer };
});
