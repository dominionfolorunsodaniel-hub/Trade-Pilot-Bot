import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "./config";

/**
 * AES-256-GCM encryption for broker API credentials.
 * Key: CREDENTIAL_ENCRYPTION_KEY = 32 random bytes, base64 (generate: openssl rand -base64 32).
 * Ciphertext format: v1.<iv>.<tag>.<data> (all base64url). Secrets are decrypted only inside the worker/server at the moment of use.
 */
function key(): Buffer {
  const raw = env("CREDENTIAL_ENCRYPTION_KEY");
  if (!raw) throw new Error("CREDENTIAL_ENCRYPTION_KEY is not configured");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("CREDENTIAL_ENCRYPTION_KEY must be 32 bytes (base64)");
  return k;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decryptSecret(blob: string): string {
  const [v, iv, tag, data] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unrecognised credential format");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
