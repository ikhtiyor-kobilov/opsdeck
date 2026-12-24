import { defineConfig } from "vitest/config";
import path from "node:path";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:5432/test";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
});
