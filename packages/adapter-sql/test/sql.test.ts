import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import SQLite from "better-sqlite3";
import mysql from "mysql2";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../../../vitest.databases.js";
import { migrate, sqlAdapter } from "../src/index.js";
import type { SqlConnection } from "../src/index.js";
import { postgresPool } from "./postgres.js";

async function prepare(connection: SqlConnection) {
  const adapter = sqlAdapter(connection);
  adapter.useSchema(resolveSchema(integrationPlugins()));
  await migrate(adapter);
  return () => sqlAdapter(connection);
}

describe("better-sqlite3", async () => {
  const create = await prepare({ sqlite: new SQLite(":memory:") });
  adapterContract(create);
  adapterIntegration(create);
});

describe("pg", async () => {
  const create = await prepare({ postgres: await postgresPool() });
  adapterContract(create);
  adapterIntegration(create);
});

// Real servers, when their URLs are set. CI always sets them.
const postgresURL = await testDatabase("postgres", "sql");
// Vitest runs the body of a skipped describe, so it is not registered at all without a URL.
if (postgresURL) {
  describe("pg, on a server", async () => {
    const pool = new pg.Pool({ connectionString: postgresURL });
    afterAll(() => pool.end());
    const create = await prepare({ postgres: pool });
    adapterContract(create);
    adapterIntegration(create);
  });
}

const mysqlURL = await testDatabase("mysql", "sql");
if (mysqlURL) {
  describe("mysql2", async () => {
    const pool = mysql.createPool({ uri: mysqlURL, timezone: "Z" });
    afterAll(() => new Promise((resolve) => pool.end(resolve)));
    const create = await prepare({ mysql: pool });
    adapterContract(create);
    adapterIntegration(create);
  });
}

it("needs a driver", () => {
  expect(() => sqlAdapter({} as SqlConnection)).toThrow(/exactly one/);
});
