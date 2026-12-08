import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../../../config/env";
import { ServiceUnavailableError } from "../../../core/http/errors";

// AES-256-GCM: it hides the token AND detects any change to the stored text (a changed byte makes
// decrypt throw instead of returning garbage). Stored as "v1.<iv>.<tag>.<cipher>", each part
// base64url. "v1" lets a later key or format change tell old rows from new ones.
const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const KEY_BYTES = 32;
const IV_BYTES = 12; // the size GCM is designed for

/** The key as 32 bytes. It is written as 64 hex characters or as base64 (openssl rand -base64 32). */
function readKey(): Buffer {
  const raw = env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    throw new ServiceUnavailableError(
      "GOOGLE_NOT_CONFIGURED",
      "Google Calendar is not set up on this server",
    );
  }
  const key = /^[0-9a-f]{64}$/i.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error(
      `GOOGLE_TOKEN_ENCRYPTION_KEY must be ${KEY_BYTES} bytes (try: openssl rand -base64 32)`,
    );
  }
  return key;
}

/** Locks a token for storage. A new random iv each time, so the same token never looks the same. */
export function encryptToken(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, readKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Unlocks a stored token. Throws when the text was changed or the key is not the one used to lock it. */
export function decryptToken(stored: string): string {
  const [version, iv, tag, encrypted] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !encrypted) {
    throw new Error("Stored token has an unknown format");
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    readKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
