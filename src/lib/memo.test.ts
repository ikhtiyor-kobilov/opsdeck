import { afterEach, describe, expect, it, vi } from "vitest";
import { memo } from "./memo";

describe("memo", () => {
  afterEach(() => vi.useRealTimers());

  it("asks once for everybody, and again when the answer is old", async () => {
    vi.useFakeTimers();
    let asked = 0;
    const read = memo(1000, async () => ++asked);
    expect(await Promise.all([read(), read(), read()])).toEqual([1, 1, 1]);
    vi.advanceTimersByTime(1001);
    expect(await read()).toBe(2);
  });

  it("does not keep an error", async () => {
    let asked = 0;
    const read = memo(1000, async () => {
      asked += 1;
      if (asked === 1) throw new Error("no database");
      return asked;
    });
    await expect(read()).rejects.toThrow("no database");
    expect(await read()).toBe(2);
  });
});
