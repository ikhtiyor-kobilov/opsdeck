import { describe, expect, it } from "vitest";
import {
  consumeBackupCode,
  generateBackupCodes,
  generateTotp,
  generateTotpSecret,
  hashBackupCode,
  totpUri,
  verifyTotp,
} from "@/lib/totp";

describe("TOTP", () => {
  it("round-trips: a freshly generated secret verifies its own current code", () => {
    const secret = generateTotpSecret();
    const code = generateTotp(secret);
    expect(verifyTotp(secret, code)).toBe(true);
  });

  it("rejects a wrong code", () => {
    const secret = generateTotpSecret();
    const code = generateTotp(secret);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(verifyTotp(secret, wrong)).toBe(false);
  });

  it("rejects malformed input instead of throwing", () => {
    const secret = generateTotpSecret();
    expect(verifyTotp(secret, "abc")).toBe(false);
    expect(verifyTotp(secret, "")).toBe(false);
    expect(verifyTotp(secret, "12345")).toBe(false);
  });

  it("tolerates one step of clock drift (±30s) but not two", () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const oneStepAgo = generateTotp(secret, now - 30_000);
    const twoStepsAgo = generateTotp(secret, now - 60_000);
    expect(verifyTotp(secret, oneStepAgo)).toBe(true);
    expect(verifyTotp(secret, twoStepsAgo)).toBe(false);
  });

  it("matches the RFC 4226 Appendix D test vector (counter=0, 6-digit truncation)", () => {
    // RFC 4226 Appendix D, secret "12345678901234567890" (ASCII), counter=0
    // -> published 10-digit HOTP 1284755224, i.e. truncated to 6 digits: 755224.
    // Independently base32-encode the ASCII secret here (not reusing the
    // module's own encoder) so this is a real cross-check, then hit
    // counter=0 via `at=0` (floor(0/1000/30) === 0).
    function independentBase32Encode(input: string): string {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      let bits = 0;
      let value = 0;
      let out = "";
      for (const byte of Buffer.from(input, "ascii")) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
          out += alphabet[(value >>> (bits - 5)) & 31];
          bits -= 5;
        }
      }
      if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
      return out;
    }

    const secret = independentBase32Encode("12345678901234567890");
    expect(generateTotp(secret, 0)).toBe("755224");
  });

  it("produces an otpauth:// URI an authenticator app can scan/import", () => {
    const secret = generateTotpSecret();
    const uri = totpUri(secret, "user@example.com");
    expect(uri).toMatch(/^otpauth:\/\/totp\//);
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain("issuer=OpsDeckBook");
    expect(uri).toContain(encodeURIComponent("user@example.com"));
  });
});

describe("backup codes", () => {
  it("generates the requested count, each unique and formatted xxxxx-xxxxx", () => {
    const codes = generateBackupCodes(10);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[0-9A-F]{5}-[0-9A-F]{5}$/);
  });

  it("consumes a matching code and removes only that one hash", () => {
    const codes = generateBackupCodes(3);
    const hashes = codes.map(hashBackupCode);
    const remaining = consumeBackupCode(hashes, codes[1]!);
    expect(remaining).not.toBeNull();
    expect(remaining).toHaveLength(2);
    expect(remaining).not.toContain(hashes[1]);
  });

  it("is case-insensitive and trims whitespace", () => {
    const codes = generateBackupCodes(1);
    const hashes = codes.map(hashBackupCode);
    const remaining = consumeBackupCode(hashes, `  ${codes[0]!.toLowerCase()}  `);
    expect(remaining).toEqual([]);
  });

  it("returns null and leaves the list untouched for an unknown code", () => {
    const codes = generateBackupCodes(2);
    const hashes = codes.map(hashBackupCode);
    expect(consumeBackupCode(hashes, "ZZZZZ-ZZZZZ")).toBeNull();
  });
});
