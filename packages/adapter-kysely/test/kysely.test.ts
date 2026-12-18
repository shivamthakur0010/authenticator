import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import SQLite from "better-sqlite3";
import { Kysely, PostgresDialect, SqliteDialect } from "kysely";
import { describe, expect, it } from "vitest";
import { kyselyAdapter, migrate, schemaSQL } from "../src/index.js";
import type { AnyKysely } from "../src/index.js";
import { postgresPool } from "./postgres.js";

/** Creates the tables the shared tests need. */
async function prepare(db: AnyKysely, tables?: Record<string, string>) {
  const adapter = kyselyAdapter(db, { tables });
  adapter.useSchema(resolveSchema(integrationPlugins()));
  await migrate(adapter);
  return () => kyselyAdapter(db, { tables });
}

const sqlite = () =>
  new Kysely({ dialect: new SqliteDialect({ database: new SQLite(":memory:") }) });
const postgres = async () =>
  new Kysely({ dialect: new PostgresDialect({ pool: await postgresPool() }) });

describe("SQLite", async () => {
  const create = await prepare(sqlite());
  adapterContract(create);
  adapterIntegration(create);
});

describe("Postgres", async () => {
  const create = await prepare(await postgres(), { user: "users", session: "sessions" });
  adapterContract(create);
  adapterIntegration(create);
});

describe("migrate", () => {
  it("can run again, and adds columns that plugins introduce", async () => {
    const db = sqlite();
    const adapter = kyselyAdapter(db);
    adapter.useSchema(resolveSchema());
    await migrate(adapter);
    adapter.useSchema(resolveSchema(integrationPlugins()));
    await migrate(adapter);
    await migrate(adapter);
    const user = (await db.introspection.getTables()).find((t) => t.name === "user")!;
    expect(user.columns.map((c) => c.name)).toContain("username");
  });

  it.each(["postgres", "mysql", "sqlite"] as const)("prints %s SQL", (provider) => {
    const text = schemaSQL(resolveSchema(integrationPlugins()), provider);
    expect(text).toMatchSnapshot();
  });
});
