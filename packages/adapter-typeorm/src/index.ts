import { AuthError, createAdapter } from "@authkit-js/core";
import type { AdapterDriver, Condition, GenericAdapter } from "@authkit-js/core";
import { IsNull, Not } from "typeorm";
import type { DataSource, EntityManager, ObjectLiteral } from "typeorm";
import { entityName } from "./entities.js";
import type { Provider } from "./entities.js";
import { queue } from "./queue.js";

export { authEntities } from "./entities.js";
export type { Provider, TableNames } from "./entities.js";

const PROVIDERS: Partial<Record<string, Provider>> = {
  postgres: "postgres",
  cockroachdb: "postgres",
  "aurora-postgres": "postgres",
  mysql: "mysql",
  mariadb: "mysql",
  "aurora-mysql": "mysql",
  "better-sqlite3": "sqlite",
  sqljs: "sqlite",
  capacitor: "sqlite",
  cordova: "sqlite",
  expo: "sqlite",
  nativescript: "sqlite",
  "react-native": "sqlite",
};

/**
 * Stores data with TypeORM, on Postgres, MySQL or SQLite. Add `authEntities` to your
 * `DataSource`, and initialize it before the first request.
 *
 * @example
 * ```ts
 * const auth = createAuth({ ..., adapter: typeormAdapter(dataSource) });
 * ```
 */
export function typeormAdapter(dataSource: DataSource): GenericAdapter {
  const provider = PROVIDERS[dataSource?.options?.type];
  if (!provider) {
    throw new AuthError(
      "CONFIG_ERROR",
      "typeormAdapter needs a TypeORM DataSource for Postgres, MySQL or SQLite.",
    );
  }
  // TypeORM gives SQLite one connection. Without a queue, a query from another request would
  // land inside whichever transaction is open.
  const run = provider === "sqlite" ? queue(dataSource) : <T>(fn: () => Promise<T>) => fn();

  const entity = (model: string) => {
    const name = entityName(model);
    if (dataSource.isInitialized && !dataSource.hasMetadata(name)) {
      throw new AuthError(
        "CONFIG_ERROR",
        `The DataSource has no entity for the "${model}" model. Add authEntities() to it.`,
      );
    }
    return name;
  };
  const filter = (where: Condition[]): ObjectLiteral =>
    Object.fromEntries(
      where.map(({ field, op, value }) => {
        const equals = value === null ? IsNull() : value;
        return [field, op === "eq" ? equals : Not(equals)];
      }),
    );

  function driver(manager: EntityManager): AdapterDriver {
    const query = (model: string) => manager.createQueryBuilder().from(entity(model), "t");
    return {
      async create(model, data) {
        await manager.insert(entity(model), { ...data });
      },
      findOne: async (model, where) =>
        (await manager.find(entity(model), { where: filter(where), take: 1 }))[0] ?? null,
      findMany: (model, where) => manager.find(entity(model), { where: filter(where) }),
      async update(model, where, data) {
        const update = manager.createQueryBuilder().update(entity(model)).set(data);
        return (await update.where(filter(where)).execute()).affected ?? 0;
      },
      async delete(model, where) {
        return (await query(model).delete().where(filter(where)).execute()).affected ?? 0;
      },
      increment: (model, id, field, by) =>
        // The update holds the row lock until the read is done.
        inTransaction(manager, async (tx) => {
          const column = dataSource.driver.escape(field);
          await tx
            .createQueryBuilder()
            .update(entity(model))
            .set({ [field]: () => `coalesce(${column}, 0) + :by` })
            .where({ id })
            .setParameter("by", by)
            .execute();
          const [row] = await tx.find<ObjectLiteral>(entity(model), { where: { id }, take: 1 });
          return Number(row?.[field]);
        }),
      transaction: (fn) => inTransaction(manager, (tx) => fn(driver(tx))),
    };
  }

  const inTransaction = <T>(manager: EntityManager, fn: (tx: EntityManager) => Promise<T>) =>
    // A transaction joins the one it is already in.
    manager.queryRunner?.isTransactionActive && manager !== dataSource.manager
      ? fn(manager)
      : manager.transaction(fn);

  const direct = driver(dataSource.manager);
  return createAdapter({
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
}
