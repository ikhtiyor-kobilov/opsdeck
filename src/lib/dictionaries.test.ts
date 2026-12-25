import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dictionaries, LOCALES, translate } from "@/lib/dictionaries";
import { admin } from "@/lib/dictionary/admin";
import { core } from "@/lib/dictionary/core";
import { knowledge } from "@/lib/dictionary/knowledge";
import { ops } from "@/lib/dictionary/ops";
import { platform } from "@/lib/dictionary/platform";
import { work } from "@/lib/dictionary/work";

const root = path.resolve(__dirname, "..");
const known = new Set(Object.keys(dictionaries.en));
const areas = new Set([...known].map((key) => key.split(".")[0]));

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "dictionary" ? [] : sources(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".test.ts") ? [full] : [];
  });
}

const code = sources(root).map((file) => ({ file: path.relative(root, file), text: fs.readFileSync(file, "utf8") }));

/** The argument text of every t(…), say(…) or translate(…) call. */
function callArguments(text: string) {
  return [...text.matchAll(/\b(?:t|say|own|translate)\(/g)].map((match) => {
    const from = match.index + match[0].length;
    let depth = 1;
    let at = from;
    for (; at < text.length && depth; at++) {
      if ("({[".includes(text[at]!)) depth++;
      else if (")}]".includes(text[at]!)) depth--;
    }
    return text.slice(from, at - 1);
  });
}

describe("dictionary", () => {
  it("has every key the source asks for", () => {
    const missing = code.flatMap(({ file, text }) =>
      callArguments(text)
        .flatMap((argument) => [...argument.matchAll(/"([a-z0-9]+\.[A-Za-z0-9_.:-]+)"/g)])
        .map((match) => match[1]!)
        .filter((key) => areas.has(key.split(".")[0]) && !known.has(key))
        .map((key) => `${key} (${file})`),
    );
    expect(missing).toEqual([]);
  });

  it("has entries behind every composed key", () => {
    const empty = code.flatMap(({ file, text }) =>
      callArguments(text)
        .flatMap((argument) => [...argument.matchAll(/`([a-z0-9]+\.[^`$]*)\$\{[^}]*\}([^`$]*)`/g)])
        .filter(([, before, after]) => ![...known].some((key) => key.startsWith(before!) && key.endsWith(after!)))
        .map((match) => `${match[0]} (${file})`),
    );
    expect(empty).toEqual([]);
  });

  it("holds nothing that is never shown", () => {
    const all = code.map(({ text }) => text).join("\n");
    const prefixes = [...all.matchAll(/`([a-z0-9]+\.[^`$]*)\$\{/g)].map((match) => match[1]!);
    const unused = [...known].filter((key) => !all.includes(`"${key}"`) && !prefixes.some((prefix) => key.startsWith(prefix)));
    expect(unused).toEqual([]);
  });

  it("defines each key in one place", () => {
    const keys = [core, ops, work, knowledge, platform, admin].flatMap((part) => Object.keys(part));
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it("uses the same placeholders in every language", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort().join();
    const uneven = [...known].filter((key) => new Set(LOCALES.map((locale) => placeholders(dictionaries[locale][key]!))).size > 1);
    expect(uneven).toEqual([]);
  });

  it("fills placeholders and leaves unknown ones visible", () => {
    expect(translate("en", "rb.minutes", { count: 3 })).toBe("3 min");
    expect(translate("en", "rb.minutes", {})).toBe("{{count}} min");
  });
});
