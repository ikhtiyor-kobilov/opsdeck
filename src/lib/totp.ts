import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * TOTP (RFC 6238) / HOTP (RFC 4226) — no third-party dependency. OpsDeckBook
 * ships zero runtime calls to external services, so this stays hand-rolled
 * rather than pulling in an authenticator library: it's ~80 lines of
 * well-specified HMAC-SHA1 math, not something that benefits from a package.
 *
 * Secrets are base32 (the format every authenticator app — Google
 * Authenticator, Authy, 1Password, Bitwarden — expects in an `otpauth://` URI
 * or manual-entry key).
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

/* --------------------------------------------------------------- base32 */

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/* ----------------------------------------------------------------- core */

/** New random 160-bit secret, base32-encoded for authenticator apps. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

function hotp(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

/** Current 6-digit code for `secret` at `at` (defaults to now). */
export function generateTotp(secret: string, at: number = Date.now()): string {
  const counter = Math.floor(at / 1000 / STEP_SECONDS);
  return hotp(secret, counter);
}

/**
 * Verifies a user-submitted code against the current step, tolerating
 * ±`driftSteps` (default 1 = ±30s) for clock skew between the server and the
 * user's device. Digit-by-digit length check first so timingSafeEqual never
 * throws on a malformed/short input.
 */
export function verifyTotp(secret: string, code: string, driftSteps = 1): boolean {
  const normalized = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  const counter = Math.floor(Date.now() / 1000 / STEP_SECONDS);
  for (let drift = -driftSteps; drift <= driftSteps; drift++) {
    const expected = hotp(secret, counter + drift);
    if (
      timingSafeEqual(Buffer.from(expected), Buffer.from(normalized)) &&
      expected.length === normalized.length
    ) {
      return true;
    }
  }
  return false;
}

/** `otpauth://` URI for QR-less manual entry or a QR the user generates themselves. */
export function totpUri(secret: string, email: string, issuer = "OpsDeckBook"): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/* ------------------------------------------------------------ recovery */

/** Ten human-typeable recovery codes (xxxx-xxxx), returned once in plaintext. */
export function generateBackupCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = randomBytes(5).toString("hex"); // 10 hex chars
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5, 10)}`.toUpperCase());
  }
  return codes;
}

export function hashBackupCode(code: string): string {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

/**
 * Checks `code` against the stored hash list and returns the remaining list
 * with the matched hash removed (recovery codes are single-use), or `null`
 * if nothing matched.
 */
export function consumeBackupCode(storedHashes: string[], code: string): string[] | null {
  const hash = hashBackupCode(code);
  const idx = storedHashes.findIndex((stored) => {
    const a = Buffer.from(stored);
    const b = Buffer.from(hash);
    return a.length === b.length && timingSafeEqual(a, b);
  });
  if (idx === -1) return null;
  return [...storedHashes.slice(0, idx), ...storedHashes.slice(idx + 1)];
}
