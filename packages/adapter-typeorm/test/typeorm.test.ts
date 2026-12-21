import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import { DataSource } from "typeorm";
import type { DataSourceOptions } from "typeorm";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../../../vitest.databases.js";
import { authEntities, typeormAdapter } from "../src/index.js";
import type { Provider } from "../src/index.js";

const schema = resolveSchema(integrationPlugins());
const tables = { user: "users" };

async function connect(provider: Provider, options: DataSourceOptions) {
  const source = await new DataSource({
    ...options,
    entities: authEntities(provider, schema, { tables }),
    synchronize: true,
  } as DataSourceOptions).initialize();
  afterAll(() => source.destroy());
  return source;
}

const postgres = await testDatabase("postgres", "typeorm");
const mysql = await testDatabase("mysql", "typeorm");
const servers: [Provider, DataSourceOptions][] = [
  ["sqlite", { type: "better-sqlite3", database: ":memory:" }],
];
if (postgres) servers.push(["postgres", { type: "postgres", url: postgres }]);
if (mysql) servers.push(["mysql", { type: "mysql", url: mysql, timezone: "Z" }]);

describe.each(servers)("%s", async (provider, options) => {
  const source = await connect(provider, options);
  const create = () => typeormAdapter(source);
  adapterContract(create);
  adapterIntegration(create);

  it("creates tables that need no further changes", async () => {
    const { upQueries } = await source.driver.createSchemaBuilder().log();
    expect(upQueries.map((q) => q.query)).toEqual([]);
  });

  it("deletes a user's rows with foreign keys", async () => {
    const runner = source.createQueryRunner();
    const table = (await runner.getTable("session"))!;
    await runner.release();
    expect(table.foreignKeys).toMatchObject([{ columnNames: ["userId"], onDelete: "CASCADE" }]);
  });
});

it("needs a supported DataSource", () => {
  expect(() => typeormAdapter({} as DataSource)).toThrow(/needs a TypeORM DataSource/);
});

it("explains missing entities", async () => {
  const source = await new DataSource({
    type: "better-sqlite3",
    database: ":memory:",
  }).initialize();
  await expect(typeormAdapter(source).getUserById("1")).rejects.toThrow(/Add authEntities/);
  await source.destroy();
});
