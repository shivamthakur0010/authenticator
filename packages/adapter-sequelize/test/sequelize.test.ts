import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import { Sequelize } from "sequelize";
import type { Options } from "sequelize";
import { afterAll, describe, expect, it } from "vitest";
import { testDatabase } from "../../../vitest.databases.js";
import { sequelizeAdapter } from "../src/index.js";

const schema = resolveSchema(integrationPlugins());
const tables = { user: "users" };

const file = join(mkdtempSync(join(tmpdir(), "authkit-")), "test.db");
const postgres = await testDatabase("postgres", "sequelize");
const mysql = await testDatabase("mysql", "sequelize");
const servers: [string, string, Options][] = [
  ["sqlite in memory", "sqlite::memory:", {}],
  ["sqlite file", `sqlite:${file}`, {}],
];
if (postgres) servers.push(["postgres", postgres, {}]);
// `underscored` checks that your own defaults cannot rename the columns.
if (mysql) servers.push(["mysql", mysql, { define: { underscored: true } }]);

describe.each(servers)("%s", async (_name, url, options) => {
  const sequelize = new Sequelize(url, { ...options, logging: false });
  afterAll(() => sequelize.close());
  const create = () => {
    const adapter = sequelizeAdapter(sequelize, { tables });
    adapter.useSchema(schema);
    return adapter;
  };
  create();
  await sequelize.sync();
  adapterContract(create);
  adapterIntegration(create);

  it("defines foreign keys and plugin columns", async () => {
    const columns = await sequelize.getQueryInterface().describeTable("users");
    expect(columns).toHaveProperty("username");
    expect(create().models.session!.getAttributes().userId).toMatchObject({
      references: { model: "users", key: "id" },
      onDelete: "CASCADE",
    });
  });
});

it("needs a supported Sequelize instance", () => {
  expect(() => sequelizeAdapter({} as Sequelize)).toThrow(/needs a Sequelize 6 instance/);
});
