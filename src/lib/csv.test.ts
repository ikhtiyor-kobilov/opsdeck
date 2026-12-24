import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";

describe("csv", () => {
  it("quotes separators, quotes and newlines", () => {
    expect(toCsv([{ a: 'x,"y"', b: "l1\nl2" }], ["a", "b"])).toBe('\uFEFFa,b\r\n"x,""y""","l1\nl2"\r\n');
  });

  it("neutralises spreadsheet formulas but leaves numbers alone", () => {
    expect(toCsv([{ a: "=1+1", b: -5 }], ["a", "b"])).toContain("'=1+1,-5");
    expect(toCsv([{ a: ["=1+1", "ok"] }], ["a"])).toContain("'=1+1; ok");
  });
});
