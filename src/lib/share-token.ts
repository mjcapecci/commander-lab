import { randomBytes } from "node:crypto";

/** 24 random bytes (192 bits) from the OS CSPRNG, base64url encoded: 32 URL-safe characters. */
export const SHARE_TOKEN_BYTES = 24;
export const SHARE_TOKEN_LENGTH = 32;

export function generateShareToken(): string {
  return randomBytes(SHARE_TOKEN_BYTES).toString("base64url");
}

/** Cheap shape check so junk in the URL never reaches the database. */
export function isShareToken(value: string): boolean {
  return value.length === SHARE_TOKEN_LENGTH && /^[A-Za-z0-9_-]+$/.test(value);
}
