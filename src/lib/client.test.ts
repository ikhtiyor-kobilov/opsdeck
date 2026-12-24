import { describe, expect, it } from "vitest";
import { changedFields } from "@/lib/client";

describe("changedFields", () => {
  it("sends what the person changed, a cleared field included, and nothing else", () => {
    const opened = { title: "a", status: "todo", assigneeId: 3 as number | null };
    expect(changedFields({ ...opened, title: "b", assigneeId: null }, opened)).toEqual({ title: "b", assigneeId: null });
    expect(changedFields({ ...opened }, opened)).toEqual({});
  });
});
