import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import SQLite from "better-sqlite3";
import mysql from "mysql2";
import { afterAll, describe, expect, it } from "vitest";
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

// MySQL runs in CI, against an empty database in a service container. The name is specific
// to this project, so the tests never touch a database of yours.
const MYSQL_URL = process.env.AUTHKIT_TEST_MYSQL_URL;
// Vitest runs the body of a skipped describe, so it is not registered at all without a URL.
if (MYSQL_URL) {
  describe("mysql2", async () => {
    const pool = mysql.createPool({ uri: MYSQL_URL, timezone: "Z" });
    afterAll(() => new Promise((resolve) => pool.end(resolve)));
    const create = await prepare({ mysql: pool });
    adapterContract(create);
    adapterIntegration(create);
  });
}

it("needs a driver", () => {
  expect(() => sqlAdapter({} as SqlConnection)).toThrow(/exactly one/);
});
