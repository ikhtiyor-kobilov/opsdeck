import { describe, expect, it } from "vitest";
import { cellText, guessDelimiter, guessType, importGrid, MAX_ROWS, parseDate, parseDelimited, parseNumber, readCell, readCells, type SheetColumn } from "@/lib/knowledge/sheets";

const column = (type: SheetColumn["type"], options?: string[]): SheetColumn => ({ id: "c1", name: "Ustun", type, options });

describe("typed values", () => {
  it("reads dates the way people write them", () => {
    expect(parseDate("2026-12-24")).toBe("2026-12-24");
    expect(parseDate("24.12.2026")).toBe("2026-12-24");
    expect(parseDate("4/1/2026")).toBe("2026-01-04");
    expect(parseDate("2026-12-24T10:00:00Z")).toBe("2026-12-24");
    expect(parseDate("31.02.2026")).toBeNull();
    expect(parseDate("ertaga")).toBeNull();
  });

  it("reads numbers with either decimal sign", () => {
    expect(parseNumber("1 234,5")).toBe(1234.5);
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber("1.234.567,8")).toBe(1234567.8);
    expect(parseNumber("1,234,567")).toBe(1234567);
    expect(parseNumber("-0,5")).toBe(-0.5);
    expect(parseNumber("12 GB")).toBeNull();
  });

  it("refuses what does not fit instead of storing something else", () => {
    expect(readCell(column("number"), "ko'p")).toBeUndefined();
    expect(readCell(column("date"), "31.02.2026")).toBeUndefined();
    expect(readCell(column("select", ["Ha", "Yo'q"]), "balki")).toBeUndefined();
    expect(readCell(column("select", ["Ha", "Yo'q"]), "HA")).toBe("Ha");
    expect(readCell(column("checkbox"), "ha")).toBe(true);
    expect(readCell(column("text"), "   ")).toBeNull();
  });

  it("keeps scripts and foreign addresses out of links and pictures", () => {
    expect(readCell(column("link"), "javascript:alert(1)")).toBeUndefined();
    expect(readCell(column("link"), "https://example.com")).toBe("https://example.com");
    expect(readCell(column("image"), "https://example.com/a.png")).toBeUndefined();
    expect(readCell(column("image"), "/api/files/0b0e7c1a-1111-4222-8333-444455556666")).toBe("/api/files/0b0e7c1a-1111-4222-8333-444455556666");
  });

  it("names the column that refused, and drops unknown ones", () => {
    expect(readCells([column("number")], { c1: "x" }).bad).toBe("Ustun");
    expect(readCells([column("number")], { c1: "5", gone: "y" })).toEqual({ cells: { c1: 5 }, bad: null });
  });
});

describe("clipboard and files", () => {
  it("reads quoted cells with line breaks and quotes inside", () => {
    expect(parseDelimited('a\t"b\nc"\t"d ""e"""\r\n1\t2\t3\r\n')).toEqual([["a", "b\nc", 'd "e"'], ["1", "2", "3"]]);
    expect(parseDelimited("a;b\n1,5;2", ";")).toEqual([["a", "b"], ["1,5", "2"]]);
  });

  it("guesses the delimiter from the first line", () => {
    expect(guessDelimiter("nom;narx, so'm;soni\n")).toBe(";");
    expect(guessDelimiter("name,price\n")).toBe(",");
    expect(guessDelimiter("one column\n")).toBe(",");
  });

  it("guesses the narrowest type and leaves codes alone", () => {
    expect(guessType(["1", "2,5", null]).type).toBe("number");
    expect(guessType(["007", "12"]).type).toBe("text");
    expect(guessType(["24.12.2026", new Date()]).type).toBe("date");
    expect(guessType(["10.0.0.1", "10.0.0.2"]).type).toBe("text");
    expect(guessType([true, false]).type).toBe("checkbox");
    expect(guessType([null, ""]).type).toBe("text");
  });

  it("turns a grid into columns and rows", () => {
    let next = 0;
    const { columns, rows, dropped } = importGrid([[null, null], ["Server", ""], ["web-1", 4], [null, null], ["db-1", 16]], () => `c${++next}`, (index) => `Ustun ${index}`);
    expect(columns.map(({ name, type }) => [name, type])).toEqual([["Server", "text"], ["Ustun 2", "number"]]);
    expect(rows).toEqual([{ c1: "web-1", c2: 4 }, { c1: "db-1", c2: 16 }]);
    expect(dropped).toBe(0);
  });

  it("says how many rows did not fit", () => {
    const grid = [["n"], ...Array.from({ length: MAX_ROWS + 3 }, (_, index) => [index + 1])];
    const { rows, dropped } = importGrid(grid, () => "c1", String);
    expect(rows).toHaveLength(MAX_ROWS);
    expect(dropped).toBe(3);
  });

  it("writes cells back as text Excel understands", () => {
    expect([cellText(null), cellText(true), cellText(false), cellText(2.5)]).toEqual(["", "1", "", "2.5"]);
  });
});
