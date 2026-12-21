import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createClient } from "@libsql/client";
import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { drizzle as betterSqlite } from "drizzle-orm/better-sqlite3";
import { drizzle as libsql } from "drizzle-orm/libsql";
import { drizzle as mysqlDrizzle } from "drizzle-orm/mysql2";
import { drizzle as nodePostgres } from "drizzle-orm/node-postgres";
import { drizzle as pglite } from "drizzle-orm/pglite";
import {
  generateDrizzleJson,
  generateMigration,
  generateMySQLDrizzleJson,
  generateMySQLMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from "drizzle-kit/api";
import mysql from "mysql2/promise";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../../../vitest.databases.js";
import { authTables, drizzleAdapter } from "../src/index.js";

const schema = resolveSchema(integrationPlugins());

/** Creates the tables the way drizzle-kit would, from `authTables`. */
async function migratePg(db: { execute(query: SQL): PromiseLike<unknown> }) {
  const tables = authTables("pg", schema);
  for (const statement of await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson(tables),
  )) {
    await db.execute(sql.raw(statement));
  }
}

async function sqliteStatements() {
  return generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson(authTables("sqlite", schema)),
  );
}

const adapterFor = (db: unknown) => () => {
  const adapter = drizzleAdapter(db);
  adapter.useSchema(schema);
  return adapter;
};

describe("Postgres (PGlite)", async () => {
  const db = pglite(new PGlite());
  await migratePg(db);
  adapterContract(adapterFor(db));
  adapterIntegration(adapterFor(db));
});

describe("SQLite (libsql)", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "authkit-")), "test.db");
  const db = libsql(createClient({ url: `file:${file}` }));
  for (const statement of await sqliteStatements()) await db.run(sql.raw(statement));
  adapterContract(adapterFor(db));
  adapterIntegration(adapterFor(db));
});

describe("SQLite (better-sqlite3, no transactions)", async () => {
  const client = new Database(":memory:");
  const db = betterSqlite(client);
  for (const statement of await sqliteStatements()) client.exec(statement);
  adapterContract(adapterFor(db), { skipTransactions: true });
  adapterIntegration(adapterFor(db));
});

// Real servers, when their URLs are set. CI always sets them.
const postgresURL = await testDatabase("postgres", "drizzle");
if (postgresURL) {
  describe("Postgres (node-postgres)", async () => {
    const pool = new pg.Pool({ connectionString: postgresURL });
    afterAll(() => pool.end());
    const db = nodePostgres(pool);
    await migratePg(db);
    adapterContract(adapterFor(db));
    adapterIntegration(adapterFor(db));
  });
}

const mysqlURL = await testDatabase("mysql", "drizzle");
if (mysqlURL) {
  describe("MySQL (mysql2)", async () => {
    const pool = mysql.createPool({ uri: mysqlURL, timezone: "Z" });
    afterAll(() => pool.end());
    const db = mysqlDrizzle(pool);
    for (const statement of await generateMySQLMigration(
      await generateMySQLDrizzleJson({}),
      await generateMySQLDrizzleJson(authTables("mysql", schema)),
    )) {
      await db.execute(sql.raw(statement));
    }
    adapterContract(adapterFor(db));
    adapterIntegration(adapterFor(db));
  });
}

it("rejects anything that is not a Drizzle database", () => {
  expect(() => drizzleAdapter({})).toThrow(/Drizzle database/);
});

it("uses your table names", () => {
  const tables = authTables("pg", schema, { tables: { user: "users" } });
  expect(Object.keys(tables)).toEqual(["user", "account", "session", "verificationToken"]);
});
