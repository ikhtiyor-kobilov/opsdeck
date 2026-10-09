import { describe, expect, it } from "vitest";
import { isSameOrigin, passwordIssues, signPayload, verifySignature } from "@/lib/security";

function req(headers: Record<string, string>) {
  return new Request("http://app.internal/api/x", { method: "POST", headers });
}

describe("isSameOrigin", () => {
  it("trusts a browser-reported same-origin request", () => {
    expect(isSameOrigin(req({ "sec-fetch-site": "same-origin" }))).toBe(true);
  });

  it("does not auto-trust a sibling-subdomain request (sec-fetch-site: same-site)", () => {
    expect(
      isSameOrigin(
        req({
          "sec-fetch-site": "same-site",
          origin: "https://evil.app.internal",
          host: "app.internal",
        }),
      ),
    ).toBe(false);
  });

  it("allows a cross-site request with no Origin header (non-browser client)", () => {
    expect(isSameOrigin(req({ "sec-fetch-site": "none" }))).toBe(true);
  });

  it("rejects a top-level navigation claiming sec-fetch-site none with an Origin set", () => {
    expect(isSameOrigin(req({ "sec-fetch-site": "none", origin: "https://evil.example" }))).toBe(false);
  });

  it("falls back to Origin/Host comparison when sec-fetch-site is absent", () => {
    expect(isSameOrigin(req({ origin: "https://app.internal", host: "app.internal" }))).toBe(true);
    expect(isSameOrigin(req({ origin: "https://evil.example", host: "app.internal" }))).toBe(false);
  });

  it("allows requests with no Origin header at all (curl/CI)", () => {
    expect(isSameOrigin(req({}))).toBe(true);
  });
});

describe("signPayload / verifySignature", () => {
  it("verifies a signature produced for the same secret and payload", () => {
    const sig = signPayload("s3cret", "payload-body");
    expect(verifySignature("s3cret", "payload-body", sig)).toBe(true);
  });

  it("rejects a signature produced with a different secret", () => {
    const sig = signPayload("s3cret", "payload-body");
    expect(verifySignature("other-secret", "payload-body", sig)).toBe(false);
  });

  it("rejects a tampered payload", () => {
    const sig = signPayload("s3cret", "payload-body");
    expect(verifySignature("s3cret", "payload-body-tampered", sig)).toBe(false);
  });
});

describe("passwordIssues", () => {
  it("accepts a strong password", () => {
    expect(passwordIssues("Str0ngPassw0rd")).toEqual([]);
  });

  it("flags a short password", () => {
    expect(passwordIssues("Ab1")).toContain("at least 10 characters");
  });

  it("flags a password missing character classes", () => {
    const issues = passwordIssues("alllowercase");
    expect(issues).toContain("an uppercase letter");
    expect(issues).toContain("a number");
  });

  it("flags a password containing the user's email handle", () => {
    expect(passwordIssues("Jane12345678", "jane@example.com")).toContain(
      "must not contain your email handle",
    );
  });
});
