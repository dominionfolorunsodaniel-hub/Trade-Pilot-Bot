import { route } from "../../../lib/http";
import { str } from "../../../lib/validate";
import { asLanguage } from "../../../lib/languages";
import { askAboutTesting } from "../../../lib/assistant";

export const runtime = "nodejs";
export const maxDuration = 30;

// No daily cap; the short window only blocks automated spam.
export const POST = route({ auth: "user", limit: { name: "ask", max: 15, seconds: 60 } }, async ({ body }) => ({
  answer: await askAboutTesting(str(body.question, "Question", 2, 1500), asLanguage(body.language))
}));
