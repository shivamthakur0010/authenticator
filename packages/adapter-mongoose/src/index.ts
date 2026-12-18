import { mongodbAdapter } from "@authkit-js/adapter-mongodb";
import type { MongodbAdapterOptions } from "@authkit-js/adapter-mongodb";
import type { GenericAdapter } from "@authkit-js/core";
import type { Connection } from "mongoose";

/**
 * Stores data through a Mongoose connection, in the same database as your models. The
 * connection may still be opening when you call this.
 *
 * @example
 * ```ts
 * await mongoose.connect(process.env.MONGODB_URL!);
 * const auth = createAuth({ ..., adapter: mongooseAdapter(mongoose.connection) });
 * ```
 */
export function mongooseAdapter(
  connection: Connection,
  options: Pick<MongodbAdapterOptions, "collections"> = {},
): GenericAdapter {
  return mongodbAdapter(() => connection.db, {
    ...options,
    // Read when first needed, so the connection can still be opening now.
    get client() {
      return connection.getClient();
    },
  });
}
