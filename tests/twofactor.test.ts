import assert from "node:assert/strict";
import { installPgShim, sqlExec } from "./pgshim";
import { base32Encode, base32Decode, totp, startSetup, enable, checkSecondFactor, twoFactorEnabled, disable, matchStep } from "../lib/twofactor";
import { positionSize } from "../lib/risk";
import { query } from "../lib/db";

process.env.CREDENTIAL_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
installPgShim();
(async () => {
  const key = Buffer.from("12345678901234567890");
  assert.equal(totp(key, 1, 8), "94287082"); // RFC 6238 test vectors
  assert.equal(totp(key, Math.floor(1111111109 / 30), 8), "07081804");
  assert.deepEqual(base32Decode(base32Encode(key)), key);
  assert.deepEqual(positionSize(1000, 1, 100, 95), { riskAmount: 10, units: 2, positionValue: 200, exceedsBalance: false });
  assert.equal(positionSize(1000, 1, 100, 100), null);
  sqlExec("TRUNCATE app_users CASCADE");
  const uid = (await query<{ id: string }>("INSERT INTO app_users (email,password_hash) VALUES ('a@b.co','x') RETURNING id"))[0].id;
  assert.equal(await twoFactorEnabled(uid), false);
  const { secret } = await startSetup(uid, "a@b.co");
  const now = Math.floor(Date.now() / 30000), at = (s: number) => totp(base32Decode(secret), s);
  assert.equal(matchStep(secret, "abc"), null);
  const codes = await enable(uid, at(now - 1));
  assert.equal(codes?.length, 8);
  assert.ok(await twoFactorEnabled(uid));
  assert.ok(await checkSecondFactor(uid, at(now)));
  assert.ok(!(await checkSecondFactor(uid, at(now))), "a code cannot be reused");
  assert.ok(await checkSecondFactor(uid, codes![0]));
  assert.ok(!(await checkSecondFactor(uid, codes![0])), "backup code is single use");
  await assert.rejects(startSetup(uid, "a@b.co"));
  await disable(uid);
  assert.equal(await twoFactorEnabled(uid), false);
  console.log("2FA and risk tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
