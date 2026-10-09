import { describe, expect, it } from "vitest";
import { parseRunSteps, renderMarkdown } from "@/lib/markdown";

describe("renderMarkdown", () => {
  it("escapes HTML in plain text so raw markup cannot be injected", () => {
    const html = renderMarkdown('<img src=x onerror="alert(1)">');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("escapes HTML inside emphasis/bold/code spans too", () => {
    const html = renderMarkdown("**<script>alert(1)</script>**");
    expect(html).not.toContain("<script>");
  });

  it("neutralizes a javascript: link target instead of rendering it live", () => {
    const html = renderMarkdown("[click me](javascript:alert(1))");
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="#"');
  });

  it("allows an https link through untouched", () => {
    const html = renderMarkdown("[docs](https://example.com/path)");
    expect(html).toContain('href="https://example.com/path"');
  });

  it("renders a checklist item with its done state", () => {
    const html = renderMarkdown("- [x] done step\n- [ ] open step");
    expect(html).toContain("is-done");
    expect(html).toContain("done step");
    expect(html).toContain("open step");
  });
});

describe("parseRunSteps", () => {
  it("extracts checklist steps with their done state", () => {
    const steps = parseRunSteps("# Runbook\n\n- [ ] first\n- [x] second\n- [X] third\n");
    expect(steps).toEqual([
      { text: "first", done: false, doneAt: null },
      { text: "second", done: true, doneAt: null },
      { text: "third", done: true, doneAt: null },
    ]);
  });

  it("ignores checklist-looking lines inside fenced code blocks", () => {
    const steps = parseRunSteps("- [ ] real step\n```\n- [ ] not a real step\n```\n");
    expect(steps).toHaveLength(1);
    expect(steps[0].text).toBe("real step");
  });

  it("returns an empty array when there are no checklist items", () => {
    expect(parseRunSteps("Just a paragraph, no checklist here.")).toEqual([]);
  });
});
