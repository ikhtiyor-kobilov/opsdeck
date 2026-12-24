import { describe, expect, it } from "vitest";
import { canChange, canControl, canSee } from "@/lib/knowledge/access";
import { fileType, imageType } from "@/lib/uploads";

const owner = { id: 1, role: "operator" } as const;
const colleague = { id: 2, role: "operator" } as const;
const viewer = { id: 3, role: "viewer" } as const;
const admin = { id: 4, role: "admin" } as const;

describe("who may read and change a record", () => {
  it("keeps a private one to its owner, also from an administrator", () => {
    const note = { ownerId: 1, visibility: "private" } as const;
    expect(canSee(note, owner)).toBe(true);
    for (const other of [colleague, viewer, admin]) {
      expect(canSee(note, other)).toBe(false);
      expect(canChange(note, other, "note:write")).toBe(false);
      expect(canControl(note, other)).toBe(false);
    }
  });

  it("lets colleagues edit a shared one, but not decide over it", () => {
    const note = { ownerId: 1, visibility: "team" } as const;
    expect(canChange(note, colleague, "note:write")).toBe(true);
    expect(canChange(note, viewer, "note:write")).toBe(false);
    expect(canControl(note, colleague)).toBe(false);
    expect(canControl(note, admin)).toBe(true);
  });

  it("does not hand records of a removed account to anybody by accident", () => {
    expect(canSee({ ownerId: null, visibility: "private" }, admin)).toBe(false);
  });
});

describe("uploaded files", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  it("goes by the bytes, not by the claim", () => {
    expect(imageType(png)).toBe("image/png");
    expect(fileType(png, "text/html")).toBe("image/png");
    expect(fileType(Buffer.from("<svg onload=alert(1)>"), "image/svg+xml")).toBe("application/octet-stream");
    expect(fileType(Buffer.from("%PDF-1.7"), "application/pdf; charset=binary")).toBe("application/pdf");
    expect(fileType(Buffer.from("x"), "")).toBe("application/octet-stream");
  });
});
