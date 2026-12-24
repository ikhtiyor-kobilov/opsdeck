import { describe, expect, it } from "vitest";
import { localizeError } from "@/lib/error-messages";
import { changeSchema, policySchema, taskSchema } from "@/lib/ops/validation";
import { teamInputSchema } from "@/lib/validation";

describe("localizeError", () => {
  it("leaves English as the API wrote it", () => {
    expect(localizeError("Insufficient permissions", "en")).toBe("Insufficient permissions");
  });

  it("translates known messages and keeps unknown ones visible", () => {
    expect(localizeError("Insufficient permissions", "uz")).toContain("ruxsat");
    expect(localizeError("Something new", "uz")).toBe("Something new");
  });

  it("knows the wording of the installed validation library", () => {
    const issues = [
      taskSchema.safeParse({ title: "x", priority: "p9", dueAt: "soon", serviceId: -1 }),
      taskSchema.safeParse({ title: "x".repeat(300) }),
      policySchema.safeParse({ name: "xx", steps: [] }),
      policySchema.safeParse({ name: "xx", steps: Array(11).fill({ delayMinutes: 5000, target: "channel" }) }),
      changeSchema.safeParse({ title: "x", kind: "maybe" }),
      teamInputSchema.safeParse({ email: "nobody" }),
    ].flatMap((result) => (result.success ? [] : result.error.issues.map((issue) => issue.message)));
    expect(issues.length).toBeGreaterThan(12);
    for (const locale of ["uz", "ru"]) expect(issues.filter((message) => localizeError(message, locale) === message)).toEqual([]);
  });

  it("keeps the field name of a validation error", () => {
    expect(localizeError("title: Too small: expected string to have >=3 characters", "uz")).toBe("title: Kamida 3 ta belgi yozing");
  });
});
