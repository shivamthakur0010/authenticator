import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dir = `${root}test/generated`;

/** Builds a client and an empty SQLite database from the schema that we publish. */
export default function setup() {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const header = `generator client {
  provider = "prisma-client"
  output   = "./client"
}
datasource db {
  provider = "sqlite"
}
`;
  writeFileSync(`${dir}/schema.prisma`, header + readFileSync(`${root}schema.prisma`, "utf8"));
  writeFileSync(
    `${dir}/prisma.config.ts`,
    `export default { schema: ${JSON.stringify(`${dir}/schema.prisma`)}, datasource: { url: ${JSON.stringify(`file:${dir}/test.db`)} } };\n`,
  );
  for (const args of [["generate"], ["db", "push"]]) {
    execFileSync("pnpm", ["exec", "prisma", ...args, "--config", `${dir}/prisma.config.ts`], {
      cwd: root,
      stdio: ["ignore", "ignore", "inherit"],
    });
  }
}
