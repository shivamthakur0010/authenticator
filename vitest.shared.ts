import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests run against the source of every package, so no build is needed first.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@yourscope\/auth-(.+)$/,
        replacement: fileURLToPath(new URL("./packages/$1/src/index.ts", import.meta.url)),
      },
    ],
  },
});
