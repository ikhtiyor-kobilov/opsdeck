import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { translate, type Locale } from "@/lib/dictionaries";
import { localizeRecord } from "@/lib/record-texts";

const show = (text: string, locale: Locale) => localizeRecord(text, locale, (key) => translate(locale, key));

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [full] : [];
  });
}

/** Every text the code writes to the audit log, with x for the values and without conditional endings. */
function writtenTexts() {
  const found: string[] = [];
  for (const file of [...files(path.resolve(__dirname, "../app/api")), ...files(__dirname)]) {
    if (/validation|record-texts|error-messages|dictionar/.test(file)) continue;
    const code = fs.readFileSync(file, "utf8");
    const calls = [...code.matchAll(/(?:await |void )audit\((.+)\);$/gm)].map((match) => match[1]!.replace(/^.*?"[\w ]+", "\w+", [^,]+, /, "").replace(/^actor, VERB\[action\].*$/, ""));
    const fields = [...code.matchAll(/^\s+summary: (.+?),?$/gm)].map((match) => match[1]!).filter((value) => /^[`"]/.test(value));
    // The scheduler writes with raw SQL so that two instances cannot write the same line twice.
    const inserts = [...code.matchAll(/INSERT INTO activity_log[^;]*?\$\{(`(?:[^`$]|\$\{[^{}]*\})*`)\}/g)].map((match) => match[1]!);
    for (const expression of [...calls, ...fields, ...inserts]) {
      const [literal] = /^(`(?:[^`$]|\$\{(?:[^{}`]|`[^`]*`)*\})*`|"[^"]*")/.exec(expression) ?? [];
      if (literal && !literal.startsWith("`${")) found.push(literal.slice(1, -1).replace(/”\$\{.*$/, "”").replace(/\$\{(?:[^{}`]|`[^`]*`)*\}/g, "x"));
    }
  }
  return found;
}

describe("localizeRecord", () => {
  it("keeps the stored English for English readers", () => {
    expect(show("signed in to the console", "en")).toBe("signed in to the console");
  });

  it("translates the values the system stores, and copies the ones people type", () => {
    expect(show("moved INC-1001 to resolved", "uz")).toBe("INC-1001 holatini o'zgartirdi: Yopildi");
    expect(show("moved task TSK-1004 to in progress", "uz")).toBe("TSK-1004 vazifasi holatini o'zgartirdi: Jarayonda");
    expect(show("granted change:approve for editor", "uz")).toBe("Yetakchi muhandis roliga huquq berdi: O'zgarishni tasdiqlash yoki rad etish");
    expect(show("Status changed from open to investigating.", "uz")).toBe("Holat o'zgardi: Ochiq, endi Tekshirilmoqda.");
    expect(show("api-2 qayta ishga tushdi.", "uz")).toBe("api-2 qayta ishga tushdi.");
  });

  it("prefers the more specific sentence", () => {
    expect(show("created runbook “DNS: qayta yuklash”", "uz")).toBe("“DNS: qayta yuklash” runbookini yaratdi");
    expect(show("deleted draft CHG-1003: EOS", "uz")).toBe("CHG-1003 qoralamasini o'chirdi: EOS");
  });

  it("has a translation for every text the code writes", () => {
    const texts = writtenTexts();
    expect(texts.length).toBeGreaterThan(40);
    expect(texts.filter((text) => show(text, "uz") === text || show(text, "ru") === text)).toEqual([]);
  });
});
