import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, describe, expect, it } from "vitest";
import { mongodbAdapter } from "../src/index.js";

const schema = resolveSchema(integrationPlugins());

async function connect(uri: string, stop: () => Promise<unknown>) {
  const client = await new MongoClient(uri).connect();
  afterAll(async () => {
    await client.close();
    await stop();
  });
  return client;
}

describe("replica set, with transactions", async () => {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const client = await connect(server.getUri(), () => server.stop());
  const create = () => {
    const adapter = mongodbAdapter(client.db("auth"), { client, collections: { user: "users" } });
    adapter.useSchema(schema);
    return adapter;
  };
  adapterContract(create);
  adapterIntegration(create);

  it("creates the indexes", async () => {
    await create().getUserById("x");
    const names = (await client.db("auth").collection("users").indexes()).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["id_unique", "email_unique", "username_unique"]));
  });
});

describe("standalone server, without transactions", async () => {
  const server = await MongoMemoryServer.create();
  const client = await connect(server.getUri(), () => server.stop());
  const create = () => {
    const adapter = mongodbAdapter(client.db("auth"), { client });
    adapter.useSchema(schema);
    return adapter;
  };
  adapterContract(create, { skipTransactions: true });
  adapterIntegration(create);
});
