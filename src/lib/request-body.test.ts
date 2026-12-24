import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { editOf, HttpError, readBody, readBytes } from "@/lib/api";
import * as opsForms from "@/lib/ops/validation";
import { taskSchema } from "@/lib/ops/validation";
import * as forms from "@/lib/validation";

/** A body that never ends, sent without a length. */
function endless() {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 64 * 1024;
      controller.enqueue(new Uint8Array(64 * 1024));
    },
  });
  const request = new Request("http://localhost/api", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  return { request, sent: () => sent };
}

describe("request bodies", () => {
  it("stops reading an endless body at the limit", async () => {
    const { request, sent } = endless();
    await expect(readBytes(request, 200_000)).rejects.toMatchObject({ status: 413 });
    expect(sent()).toBeLessThan(500_000);
  });

  it("refuses a declared size without reading", async () => {
    const request = new Request("http://localhost/api", { method: "POST", body: "{}", headers: { "content-length": "5000000" } });
    await expect(readBytes(request)).rejects.toBeInstanceOf(HttpError);
  });

  it("keeps characters that arrive split between two chunks", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ title: "Совутиш ўчди" }));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    const request = new Request("http://localhost/api", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect((await readBody(request, editOf(taskSchema))).title).toBe("Совутиш ўчди");
  });

  it("an edit leaves alone every field it does not mention", async () => {
    for (const schema of Object.values({ ...forms, ...opsForms })) {
      if (!(schema instanceof z.ZodObject)) continue;
      const input = editOf(schema as z.ZodObject<z.ZodRawShape>).parse({});
      expect(Object.values(input).filter((value) => value !== undefined)).toEqual([]);
    }
    expect(editOf(taskSchema).parse({ title: "Yangi nom", status: "done" })).toMatchObject({ title: "Yangi nom", status: "done" });
    expect(editOf(taskSchema).safeParse({ title: "" }).success).toBe(false);
  });

  it("answers a hostile list briefly", async () => {
    const body = `{"title":"xxxx","serviceIds":[${Array(300_000).fill('""').join(",")}]}`;
    const error = await readBody(new Request("http://localhost/api", { method: "POST", body }), opsForms.changeSchema).catch((e: Error) => e);
    expect((error as Error).message.length).toBeLessThan(2000);
  });

  it("no route builds an edit with partial()", () => {
    const root = path.resolve(__dirname, "../app/api");
    const files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((file) => file.endsWith("route.ts"));
    expect(files.filter((file) => fs.readFileSync(path.join(root, file), "utf8").includes(".partial()"))).toEqual([]);
  });

  it("no route reads a body without a limit", () => {
    const root = path.resolve(__dirname, "../app/api");
    const direct = (fs.readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith("route.ts") && !file.replaceAll("\\", "/").startsWith("telegram/webhook"))
      .filter((file) => /request\.(json|text|formData|arrayBuffer|blob)\(\)/.test(fs.readFileSync(path.join(root, file), "utf8")));
    expect(direct).toEqual([]);
  });
});
