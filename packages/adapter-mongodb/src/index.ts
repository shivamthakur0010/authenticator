import { AuthError, createAdapter } from "@authkit-js/core";
import type { AdapterDriver, AuthSchema, Condition, GenericAdapter } from "@authkit-js/core";

// Typed loosely so any 6.x or 7.x driver fits, including the copy inside Mongoose.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;
type MongoClient = any;
type ClientSession = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Options for `mongodbAdapter`. */
export interface MongodbAdapterOptions {
  /** Needed for transactions, which also need a replica set or a sharded cluster. */
  client?: MongoClient;
  /** Your collection names, if they differ from the model names, e.g. `{ user: "users" }`. */
  collections?: Partial<Record<string, string>>;
}

const MONGO_TYPES: Record<string, string> = {
  string: "string",
  number: "number",
  date: "date",
  boolean: "bool",
};

/**
 * Stores data in MongoDB. The adapter creates the indexes it needs on first use.
 *
 * Writes that belong together, such as a new user and their account, run in a transaction when
 * you pass `client` and the server is a replica set. Otherwise they run one after another.
 *
 * @example
 * ```ts
 * const client = new MongoClient(process.env.MONGODB_URL!);
 * const auth = createAuth({ ..., adapter: mongodbAdapter(client.db(), { client }) });
 * ```
 */
export function mongodbAdapter(
  db: Db | (() => Db),
  options: MongodbAdapterOptions = {},
): GenericAdapter {
  const getDb: () => Db = typeof db === "function" ? db : () => db;
  let schema: AuthSchema | undefined;
  let indexes: Promise<void> | undefined;
  let transactions: Promise<boolean> | undefined;

  const collectionName = (model: string) => options.collections?.[model] ?? model;
  const collection = (model: string) => getDb().collection(collectionName(model));

  async function createIndexes(current: AuthSchema) {
    for (const [model, table] of Object.entries(current)) {
      const specs: object[] = [{ key: { id: 1 }, name: "id_unique", unique: true }];
      for (const [field, def] of Object.entries(table.fields)) {
        if (field === "id") continue;
        if (def.unique) {
          specs.push({
            key: { [field]: 1 },
            name: field + "_unique",
            unique: true,
            // Many documents may lack the value, such as users without an email address.
            partialFilterExpression: { [field]: { $type: MONGO_TYPES[def.type] ?? "string" } },
          });
        } else if (def.index || def.references) {
          specs.push({ key: { [field]: 1 }, name: field + "_idx" });
        }
      }
      for (const group of table.unique) {
        const key = Object.fromEntries(group.map((f) => [f, 1]));
        specs.push({ key, name: group.join("_") + "_unique", unique: true });
      }
      for (const group of table.indexes) {
        const key = Object.fromEntries(group.map((f) => [f, 1]));
        specs.push({ key, name: group.join("_") + "_idx" });
      }
      await collection(model).createIndexes(specs);
    }
  }

  /** Creates indexes once per schema, before the first query. */
  function ready(): Promise<void> | undefined {
    if (!indexes && schema) {
      indexes = createIndexes(schema).catch((error: unknown) => {
        indexes = undefined;
        throw error;
      });
    }
    return indexes;
  }

  /** Transactions need a client and a replica set or mongos. */
  function supportsTransactions(): Promise<boolean> {
    if (!options.client) return Promise.resolve(false);
    const check: Promise<boolean> =
      transactions ??
      getDb()
        .admin()
        .command({ hello: 1 })
        .then(
          (hello: { setName?: string; msg?: string }) =>
            !!hello.setName || hello.msg === "isdbgrid",
        );
    transactions = check;
    return check;
  }

  const filter = (where: Condition[]) =>
    Object.fromEntries(
      where.map(({ field, op, value }) => [field, op === "eq" ? value : { $ne: value }]),
    );

  function driver(session?: ClientSession): AdapterDriver {
    const opts = { session, projection: { _id: 0 } };
    return {
      async create(model, data) {
        await ready();
        // insertOne adds `_id` to the object it is given.
        await collection(model).insertOne({ ...data }, { session });
      },
      async findOne(model, where) {
        await ready();
        return collection(model).findOne(filter(where), opts);
      },
      async findMany(model, where) {
        await ready();
        return collection(model).find(filter(where), opts).toArray();
      },
      async update(model, where, data) {
        await ready();
        const result = await collection(model).updateMany(
          filter(where),
          { $set: data },
          { session },
        );
        return result.matchedCount;
      },
      async delete(model, where) {
        await ready();
        const result = await collection(model).deleteMany(filter(where), { session });
        return result.deletedCount;
      },
      async increment(model, id, field, by) {
        await ready();
        // A pipeline update, because $inc fails on a null value.
        const current = "$" + field;
        const row = await collection(model).findOneAndUpdate(
          { id },
          [{ $set: { [field]: { $add: [{ $ifNull: [current, 0] }, by] } } }],
          { ...opts, returnDocument: "after" },
        );
        if (!row) throw new AuthError("NOT_FOUND");
        return Number(row[field]);
      },
      async transaction(fn) {
        if (session || !(await supportsTransactions())) return fn(driver(session));
        return options.client.withSession((s: ClientSession) =>
          s.withTransaction(() => fn(driver(s))),
        );
      },
    };
  }

  const adapter = createAdapter({ driver: driver(), capabilities: { json: true } });
  const useSchema = adapter.useSchema.bind(adapter);
  return Object.assign(adapter, {
    useSchema(next: AuthSchema) {
      useSchema(next);
      schema = next;
      indexes = undefined;
    },
  });
}
