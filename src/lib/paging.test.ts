import { describe, expect, it } from "vitest";
import { apiSlice, paged, pageOf } from "@/lib/paging";

const all = Array.from({ length: 101 }, (_, index) => index);
const list = (slice: Parameters<typeof paged>[0], rows = all) => paged(slice, Promise.resolve([{ total: rows.length }]), async (limit, offset) => rows.slice(offset, offset + limit));

describe("paging", () => {
  it("shows every record exactly once", async () => {
    const pages = await Promise.all([1, 2, 3].map((page) => list({ page })));
    expect(pages.flatMap((page) => page.rows)).toEqual(all);
    expect(pages[0]).toMatchObject({ total: 101, pages: 3, size: 50 });
  });

  it("falls back to the last page, but gives a script an empty one", async () => {
    expect(await list({ page: 9 })).toMatchObject({ page: 3, rows: [100] });
    expect(await list({ page: 9, strict: true })).toMatchObject({ page: 9, rows: [] });
    expect(await list({ page: 4 }, [])).toMatchObject({ page: 1, pages: 1, rows: [] });
  });

  it("reads the page from an address nobody should trust", () => {
    expect([undefined, "", "abc", "-3", "0", "2.7", "1e99"].map(pageOf)).toEqual([1, 1, 1, 1, 1, 2, 10_000]);
    expect(apiSlice(new URLSearchParams("page=2"))).toMatchObject({ page: 2, strict: true });
  });
});
