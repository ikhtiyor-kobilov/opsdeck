import { describe, expect, it } from "vitest";
import { noteBody, noteTitle, outline, parseRunSteps, renderMarkdown, stepHtml, toggleTask } from "./markdown";

describe("renderMarkdown", () => {
  // Each of these used to match no block rule and spin forever.
  it.each(["| a lone pipe", "  # indented heading", "text\n| pipe after text", "|x|\nno separator row"])("terminates on %j", (source) => {
    expect(renderMarkdown(source)).toContain("<");
  }, 2000);
  it("escapes markup and refuses script links", () => {
    expect(renderMarkdown("<img src=x onerror=alert(1)>")).not.toContain("<img");
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("javascript:");
  });
  it("turns GitHub callouts into labelled notes", () => {
    const labels = { note: "Eslatma", tip: "Maslahat", important: "Muhim", warning: "Diqqat", caution: "Xavfli" };
    expect(renderMarkdown("> [!WARNING]\n> Avval zaxira nusxa oling", labels)).toBe('<blockquote class="md-warning" role="note"><strong>Diqqat</strong><br />Avval zaxira nusxa oling</blockquote>');
    expect(renderMarkdown("> oddiy iqtibos", labels)).toBe("<blockquote>oddiy iqtibos</blockquote>");
    expect(renderMarkdown("> [!OTHER] matn", labels)).toContain("[!OTHER]");
  });
  it("renders tables and tasks", () => {
    expect(renderMarkdown("| a | b |\n|---|---|\n| 1 | 2 |")).toContain("<td>1</td>");
    expect(renderMarkdown("- [x] done")).toContain("is-done");
  });
  it("keeps counting after a command between two numbered steps", () => {
    const html = renderMarkdown("1. stop\n   ```bash\n   systemctl stop x\n   ```\n2. start\n   - check\n3. done");
    expect(html).toContain('<ol start="2">');
    expect(html).toContain('<ol start="3">');
    expect(html).toContain('<ul style="margin-left:1.35rem">');
    expect(html).toContain("<code>systemctl stop x</code>");
  });
  it("shows the markup of a step without links inside the button", () => {
    expect(stepHtml("run `df -h`, see [wiki](https://a.b) <b>")).toBe("run <code>df -h</code>, see wiki &lt;b&gt;");
  });
});

describe("parseRunSteps", () => {
  it("ignores checkboxes inside code fences", () => {
    expect(parseRunSteps("- [ ] one\n```\n- [ ] not a step\n```\n- [x] two").map((s) => s.text)).toEqual(["one", "two"]);
  });
  it("takes every line that is drawn as a checkbox", () => {
    expect(parseRunSteps("1. [ ] one\n2) [x] two").map((s) => s.text)).toEqual(["one", "two"]);
  });
});

describe("pictures and links", () => {
  it("shows pictures from the console and refuses script addresses", () => {
    const html = renderMarkdown("![sxema](/api/files/0b0e7c1a-1111-4222-8333-444455556666)");
    expect(html).toContain('src="/api/files/0b0e7c1a-1111-4222-8333-444455556666"');
    expect(html).toContain('alt="sxema"');
    expect(html).not.toContain("style=");
    expect(renderMarkdown("![x](/api/files/0b0e7c1a-1111-4222-8333-444455556666#1200x800)")).toContain('style="--w:1200;--h:800"');
    expect(renderMarkdown("![x](/api/files/0b0e7c1a-1111-4222-8333-444455556666#1x2;color:red)")).not.toContain("style=");
    expect(renderMarkdown("![x](javascript:alert(1))")).not.toContain("javascript:");
    expect(renderMarkdown('![a" onerror="alert(1)](/api/files/0b0e7c1a-1111-4222-8333-444455556666)')).not.toContain('" onerror="');
  });
});

describe("notes", () => {
  it("takes the title from the first words", () => {
    expect(noteTitle("\n## **Nginx** 502\nmatn")).toBe("Nginx 502");
    expect(noteTitle("![rasm](/api/files/x)\n- [ ] logni [ko'rish](https://a.b)")).toBe("logni ko'rish");
    expect(noteTitle("![rasm](/api/files/x)")).toBe("");
    expect(noteTitle("so'z ".repeat(40)).length).toBeLessThanOrEqual(81);
  });

  it("does not repeat the title in the text, and loses nothing", () => {
    expect(noteBody("VPN", "# VPN\nmatn")).toBe("matn");
    expect(noteBody("Boshqa", "# VPN\nmatn")).toBe("# VPN\nmatn");
    for (const body of ["```bash\ndf -h\n```", "- [ ] bir\n- [ ] ikki", "so'z ".repeat(40), "| a | b |\n|---|---|"]) expect(noteBody(noteTitle(body), body)).toBe(body);
    expect(noteTitle("```bash\ndf -h\n```")).toBe("df -h");
  });

  it("ticks the step that was clicked, not one inside code", () => {
    const source = "- [ ] bir\n```\n- [ ] kod\n```\n- [x] ikki";
    expect(toggleTask(source, 1)).toBe("- [ ] bir\n```\n- [ ] kod\n```\n- [ ] ikki");
    expect(toggleTask(toggleTask(source, 0), 0)).toBe(source);
  });

  it("lists the headings outside code", () => {
    expect(outline("# Bir\n```\n# izoh\n```\n## `Ikki`").map(({ level, text }) => [level, text])).toEqual([[1, "Bir"], [2, "Ikki"]]);
  });
});
