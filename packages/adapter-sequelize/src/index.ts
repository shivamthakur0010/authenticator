import { AuthError, createAdapter, resolveSchema } from "@authkit-js/core";
import type { AdapterDriver, AuthSchema, Condition, GenericAdapter } from "@authkit-js/core";
import { Op } from "sequelize";
import type { Sequelize, Transaction, WhereOptions } from "sequelize";
import { defineAuthModels } from "./models.js";
import type { AuthModels, TableNames } from "./models.js";
import { queue } from "./queue.js";

export { defineAuthModels } from "./models.js";
export type { AuthModels, TableNames } from "./models.js";

const DIALECTS = ["postgres", "mysql", "mariadb", "sqlite"];

/** Options for `sequelizeAdapter`. */
export interface SequelizeAdapterOptions {
  /** Your table names, if they differ from the model names, e.g. `{ user: "users" }`. */
  tables?: TableNames;
}

/** A Sequelize adapter, with the models it uses. */
export interface SequelizeAdapter extends GenericAdapter {
  readonly models: AuthModels;
}

/**
 * Stores data with Sequelize 6, on Postgres, MySQL or SQLite. `createAuth` defines the models,
 * including plugin columns, so `sequelize.sync()` or your migrations can create the tables.
 *
 * @example
 * ```ts
 * const auth = createAuth({ ..., adapter: sequelizeAdapter(sequelize) });
 * await sequelize.sync();
 * ```
 */
export function sequelizeAdapter(
  sequelize: Sequelize,
  options: SequelizeAdapterOptions = {},
): SequelizeAdapter {
  const dialect = typeof sequelize?.getDialect === "function" ? sequelize.getDialect() : "";
  if (!DIALECTS.includes(dialect)) {
    throw new AuthError(
      "CONFIG_ERROR",
      "sequelizeAdapter needs a Sequelize 6 instance for Postgres, MySQL or SQLite.",
    );
  }
  // SQLite allows one writer, and an in-memory database has one connection. Without a queue, a
  // query from another request could land inside an open transaction, or fail as busy.
  const run = dialect === "sqlite" ? queue(sequelize) : <T>(fn: () => Promise<T>) => fn();

  let defined: AuthModels | undefined;
  const models = () => (defined ??= defineAuthModels(sequelize, resolveSchema(), options));
  const table = (model: string) => {
    const found = models()[model];
    if (!found) throw new AuthError("CONFIG_ERROR", `No table for the "${model}" model.`);
    return found;
  };
  const filter = (where: Condition[]): WhereOptions =>
    Object.fromEntries(
      where.map(({ field, op, value }) => [field, { [op === "eq" ? Op.eq : Op.ne]: value }]),
    );

  function driver(transaction?: Transaction): AdapterDriver {
    const find = async (model: string, where: Condition[], limit?: number) =>
      (await table(model).findAll({ where: filter(where), limit, transaction })).map((row) =>
        row.get({ plain: true }),
      );
    return {
      async create(model, data) {
        await table(model).create({ ...data }, { transaction });
      },
      findOne: async (model, where) => (await find(model, where, 1))[0] ?? null,
      findMany: (model, where) => find(model, where),
      async update(model, where, data) {
        const target = { where: filter(where), transaction };
        const [changed] = await table(model).update(data, target);
        if (changed > 0 || dialect === "postgres" || dialect === "sqlite") return changed;
        // Sequelize makes MySQL count changed rows, so one that already had these values counts
        // as 0 but still matches. The lock makes MySQL read the latest data.
        return (await table(model).findAll({ ...target, attributes: ["id"], lock: true })).length;
      },
      delete: (model, where) => table(model).destroy({ where: filter(where), transaction }),
      increment: (model, id, field, by) =>
        // The update holds the row lock until the read is done.
        inTransaction(transaction, async (tx) => {
          const column = sequelize.getQueryInterface().quoteIdentifier(field, true);
          const next = sequelize.literal(`coalesce(${column}, 0) + ${Number(by)}`);
          const target = { where: { id }, transaction: tx };
          await table(model).update({ [field]: next }, { ...target, validate: false });
          return Number((await table(model).findOne(target))?.get(field));
        }),
      transaction: (fn) => inTransaction(transaction, (tx) => fn(driver(tx))),
    };
  }

  const inTransaction = <T>(
    current: Transaction | undefined,
    fn: (tx: Transaction) => Promise<T>,
  ) =>
    // A transaction joins the one it is already in.
    current ? fn(current) : sequelize.transaction(fn);

  const direct = driver();
  const adapter = createAdapter({
    driver: {
      create: (...args) => run(() => direct.create(...args)),
      findOne: (...args) => run(() => direct.findOne(...args)),
      findMany: (...args) => run(() => direct.findMany(...args)),
      update: (...args) => run(() => direct.update(...args)),
      delete: (...args) => run(() => direct.delete(...args)),
      increment: (...args) => run(() => direct.increment(...args)),
      transaction: (fn) => run(() => direct.transaction!(fn)),
    },
  });
  const useSchema = adapter.useSchema.bind(adapter);
  return Object.defineProperties(adapter, {
    models: { get: models, enumerable: true },
    useSchema: {
      value(schema: AuthSchema) {
        useSchema(schema);
        defined = defineAuthModels(sequelize, schema, options);
      },
    },
  }) as SequelizeAdapter;
}
