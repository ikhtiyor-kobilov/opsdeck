import { describe, expect, it } from "vitest";
import { LOCALES } from "@/lib/dictionaries";
import { parseRunSteps, renderMarkdown } from "@/lib/markdown";
import { TRACKS } from "@/lib/ops/options";
import { listTemplates, templateDraft } from "@/lib/ops/runbook-templates";
import { runbookInputSchema } from "@/lib/validation";

describe("runbook templates", () => {
  it("serves every track", () => {
    const tracks = listTemplates("en").map((template) => template.track);
    for (const track of TRACKS) expect(tracks.filter((candidate) => candidate === track).length).toBeGreaterThanOrEqual(3);
  });

  it("gives a draft the API accepts and people can run, in every language", () => {
    for (const locale of LOCALES) {
      for (const { id } of listTemplates(locale)) {
        const draft = templateDraft(id, locale)!;
        const parsed = runbookInputSchema.safeParse({ ...draft, status: "draft" });
        expect(parsed.error?.issues ?? [], `${id} ${locale}`).toEqual([]);
        expect(parseRunSteps(draft.body).length, `${id} ${locale}`).toBeGreaterThanOrEqual(4);
        expect((draft.body.match(/^```/gm) ?? []).length % 2).toBe(0);
        if (draft.body.includes("<")) expect(renderMarkdown(draft.body)).toContain("&lt;");
      }
    }
  });

  it("has the same steps in every language", () => {
    for (const { id } of listTemplates("en")) {
      const counts = LOCALES.map((locale) => parseRunSteps(templateDraft(id, locale)!.body).length);
      expect(new Set(counts).size, id).toBe(1);
    }
  });

  it("knows the blank outline and refuses the rest", () => {
    expect(parseRunSteps(templateDraft("blank", "uz")!.body)).toHaveLength(5);
    expect(templateDraft("nope", "uz")).toBeNull();
    expect(templateDraft(undefined, "uz")).toBeNull();
  });
});
