import { describe, expect, it } from "vitest";
import { attachmentHeaders } from "@/lib/attachments";

describe("attachmentHeaders", () => {
  it("never lets an uploaded page or drawing run in the app", () => {
    for (const type of ["text/html", "TEXT/HTML; charset=utf-8", "image/svg+xml", "application/xhtml+xml", "text/xml", "application/javascript", "", "nonsense"]) {
      const headers = attachmentHeaders("report.html", type);
      expect(headers["content-type"]).toBe("application/octet-stream");
      expect(headers["content-disposition"]).toMatch(/^attachment;/);
    }
  });

  it("opens screenshots and logs in the browser", () => {
    expect(attachmentHeaders("a.png", "image/png")).toMatchObject({ "content-type": "image/png", "content-disposition": expect.stringMatching(/^inline;/) });
    expect(attachmentHeaders("a.log", "text/plain")["content-type"]).toBe("text/plain; charset=utf-8");
  });

  it("keeps the name in any alphabet and cannot be broken out of", () => {
    expect(attachmentHeaders("журнал.log", "text/plain")["content-disposition"]).toBe(`inline; filename="______.log"; filename*=UTF-8''%D0%B6%D1%83%D1%80%D0%BD%D0%B0%D0%BB.log`);
    const tricky = attachmentHeaders('a"; x="\r\nset-cookie: b\ud800', "image/png")["content-disposition"]!;
    expect(tricky).not.toMatch(/[\r\n]/);
    expect(() => new Headers({ "content-disposition": tricky })).not.toThrow();
  });
});
