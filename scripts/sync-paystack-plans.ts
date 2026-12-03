/** Creates a monthly Paystack plan for every active plan that does not have one yet. Needs PAYSTACK_SECRET_KEY + DATABASE_URL. */
import { query } from "../lib/db";
import { createPlan } from "../lib/paystack";

async function main() {
  const plans = await query<{ code: string; name: string; price_kobo: string }>("SELECT code, name, price_kobo::text FROM plans WHERE active AND paystack_plan_code IS NULL ORDER BY rank");
  for (const p of plans) {
    const created = await createPlan({ name: p.name, amountKobo: Number(p.price_kobo) });
    await query("UPDATE plans SET paystack_plan_code = $2, updated_at = NOW() WHERE code = $1 RETURNING code", [p.code, created.plan_code]);
    console.log(`${p.code}: ${created.plan_code}`);
  }
  if (!plans.length) console.log("All plans already have a Paystack plan code.");
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
