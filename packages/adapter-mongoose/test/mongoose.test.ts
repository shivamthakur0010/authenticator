import { adapterContract, adapterIntegration, integrationPlugins } from "@authkit-js/adapter-test";
import { resolveSchema } from "@authkit-js/core";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { afterAll, describe } from "vitest";
import { mongooseAdapter } from "../src/index.js";

describe("mongoose", async () => {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const connection = await mongoose
    .createConnection(server.getUri(), { dbName: "auth" })
    .asPromise();
  afterAll(async () => {
    await connection.close();
    await server.stop();
  });
  const create = () => {
    const adapter = mongooseAdapter(connection);
    adapter.useSchema(resolveSchema(integrationPlugins()));
    return adapter;
  };
  adapterContract(create);
  adapterIntegration(create);
});
