import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, readPreferences } from "@/lib/preferences";
import { DEFAULT_SECTIONS, SECTION_KEYS, openSections, readSections, sectionOfApi } from "@/lib/sections";

describe("sections", () => {
  it("opens everything until an administrator says otherwise", () => {
    expect(readSections(undefined)).toEqual(DEFAULT_SECTIONS);
    expect(openSections(readSections({}), "viewer")).toEqual(SECTION_KEYS);
  });

  it("keeps a section closed, ignores unknown names and roles", () => {
    const access = readSections({ alerts: [], changes: ["admin", "boss"], racks: ["admin"] });
    expect(access.alerts).toEqual([]);
    expect(access.changes).toEqual(["admin"]);
    expect(access).not.toHaveProperty("racks");
    expect(openSections(access, "operator")).not.toContain("changes");
    expect(openSections(access, "admin")).toContain("changes");
    expect(openSections(access, "admin")).not.toContain("alerts");
  });

  it("knows which section an API path belongs to", () => {
    expect(sectionOfApi("/api/tasks/5")).toBe("tasks");
    expect(sectionOfApi("/api/runs/5")).toBe("runbooks");
    expect(sectionOfApi("/api/export/incidents")).toBe("incidents");
    expect(sectionOfApi("/api/sheets/3/rows")).toBe("sheets");
    // The router decodes an address before it picks the export, so the guard has to as well.
    expect(sectionOfApi("/api/export/%69ncidents")).toBe("incidents");
    expect(sectionOfApi("/api/%74asks")).toBe("tasks");
    expect(sectionOfApi("/api/export/%E0%A4%A")).toBeNull();
    expect(sectionOfApi("/api/constructor")).toBeNull();
    // Pictures load even where the Files section is off, and these belong to nobody.
    for (const open of ["/api/files/x", "/api/settings", "/api/health", "/api/export", "/"]) expect(sectionOfApi(open)).toBeNull();
  });
});

describe("preferences", () => {
  it("survives values of another version", () => {
    expect(readPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences({ density: "compact", effects: "party", hidden: ["racks"], startPage: "notes" })).toEqual({ ...DEFAULT_PREFERENCES, density: "compact", startPage: "notes" });
  });
});
