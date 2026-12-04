import assert from "node:assert/strict";
import { installPgShim, sqlExec } from "./pgshim";
import { handleMessage, secretOk, webhookSecret } from "../lib/telegramBot";
import { newLinkCode } from "../lib/telegram";
import { query } from "../lib/db";

process.env.TELEGRAM_BOT_TOKEN = "123:test";
installPgShim();
(async () => {
  assert.ok(secretOk(webhookSecret("123:test"))); assert.ok(!secretOk("wrong")); assert.ok(!secretOk(null));
  sqlExec("TRUNCATE app_users, rate_limits CASCADE");
  const uid = (await query<{ id: string }>("INSERT INTO app_users (email,password_hash) VALUES ('t@b.co','x') RETURNING id"))[0].id;
  assert.match(await handleMessage("55", "/latest"), /Connect your account/);
  const code = await newLinkCode(uid);
  assert.match(await handleMessage("55", `/start ${code}`), /Connected/);
  assert.match(await handleMessage("66", `/start ${code}`), /expired or was already used/);
  assert.match(await handleMessage("55", "/latest"), /No setup/);
  assert.match(await handleMessage("55", "/status"), /no bots/);
  const old = await newLinkCode(uid);
  sqlExec("UPDATE user_telegram SET updated_at = NOW() - INTERVAL '20 minutes'");
  assert.match(await handleMessage("55", `/start ${old}`), /expired/);
  await handleMessage("77", `/start ${await newLinkCode(uid)}`);
  assert.match(await handleMessage("77", "/stop"), /stopped/);
  assert.match(await handleMessage("77", "/status"), /Connect your account/);
  console.log("telegram bot tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
