import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * Drizzle drops the table name from a column in a query on a single table, so
 * `where a.service_id = ${services.id}` inside a sub-select silently compares
 * the inner table with itself. The outer row must be written ${services}.id.
 */
it("names the outer table in every sub-select of a query without joins", () => {
  const wrong = ["queries.ts", "ops/queries.ts"].flatMap((file) =>
    fs
      .readFileSync(path.join(__dirname, file), "utf8")
      .split(/\bdb\s*\.select|\bdb\n\s+\.select/)
      .slice(1)
      .map((query) => query.split(/;\n|\n\n/)[0]!)
      .filter((query) => /\.from\(/.test(query) && !/Join\(/.test(query))
      .flatMap((query) => query.match(/\(select[^`]*= \$\{\w+\.\w+\}/g) ?? []),
  );
  expect(wrong).toEqual([]);
});
