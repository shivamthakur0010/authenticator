import { createAdapter } from "@authkit-js/core";
import type { AdapterDriver, Condition, GenericAdapter } from "@authkit-js/core";
import { MysqlAdapter, SqliteAdapter, sql } from "kysely";
import type { Kysely } from "kysely";
import { tableName } from "./names.js";
import type { TableNames } from "./names.js";

export { migrate, schemaSQL } from "./migrate.js";
export type { Provider, TableNames } from "./names.js";

// Table names are only known at run time, so the database type is open.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyKysely = Kysely<any>;

/** Options for `kyselyAdapter`. */
export interface KyselyAdapterOptions {
  /** Your table names, if they differ from the model names, e.g. `{ user: "users" }`. */
  tables?: TableNames;
}

/** An adapter that can also create its own tables with `migrate`. */
export interface KyselyAdapter extends GenericAdapter {
  readonly kysely: AnyKysely;
  readonly provider: "postgres" | "mysql" | "sqlite";
  readonly tables: TableNames;
}

function detectProvider(db: AnyKysely): KyselyAdapter["provider"] {
  const adapter = db.getExecutor().adapter;
  if (adapter instanceof SqliteAdapter) return "sqlite";
  if (adapter instanceof MysqlAdapter) return "mysql";
  return "postgres";
}

/**
 * Stores data with Kysely, on Postgres, MySQL or SQLite (including Cloudflare D1, Bun and
 * PGlite). Create the tables with `migrate`, or with the SQL from `schemaSQL`.
 *
 * @example
 * ```ts
 * const adapter = kyselyAdapter(db);
 * const auth = createAuth({ ..., adapter });
 * await migrate(adapter); // after createAuth, so plugin columns are included
 * ```
 */
export function kyselyAdapter(db: AnyKysely, options: KyselyAdapterOptions = {}): KyselyAdapter {
  const provider = detectProvider(db);
  const tables = options.tables ?? {};
  const returning = db.getExecutor().adapter.supportsReturning;

  function driver(k: AnyKysely): AdapterDriver {
    const table = (model: string) => tableName(tables, model);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter = <Q extends { where: (...args: any[]) => Q }>(query: Q, where: Condition[]) =>
      where.reduce(
        (q, { field, op, value }) =>
          value === null
            ? q.where(field, op === "eq" ? "is" : "is not", null)
            : q.where(field, op === "eq" ? "=" : "<>", value),
        query,
      );

    async function increment(model: string, id: string, field: string, by: number) {
      const query = k
        .updateTable(table(model))
        .set({ [field]: sql`coalesce(${sql.ref(field)}, 0) + ${by}` })
        .where("id", "=", id);
      if (returning) {
        const row = await query.returning(field).executeTakeFirst();
        return Number(row?.[field]);
      }
      // Without RETURNING, read inside the transaction while the update holds the row lock.
      const run = async (tx: AnyKysely) => {
        await tx
          .updateTable(table(model))
          .set({ [field]: sql`coalesce(${sql.ref(field)}, 0) + ${by}` })
          .where("id", "=", id)
          .execute();
        const row = await tx
          .selectFrom(table(model))
          .select(field)
          .where("id", "=", id)
          .executeTakeFirst();
        return Number(row?.[field]);
      };
      return k.isTransaction ? run(k) : k.transaction().execute(run);
    }

    return {
      async create(model, data) {
        await k.insertInto(table(model)).values(data).execute();
      },
      findOne: async (model, where) =>
        (await filter(k.selectFrom(table(model)).selectAll(), where).executeTakeFirst()) ?? null,
      findMany: (model, where) => filter(k.selectFrom(table(model)).selectAll(), where).execute(),
      async update(model, where, data) {
        const result = await filter(
          k.updateTable(table(model)).set(data),
          where,
        ).executeTakeFirst();
        return Number(result.numUpdatedRows);
      },
      async delete(model, where) {
        const result = await filter(k.deleteFrom(table(model)), where).executeTakeFirst();
        return Number(result.numDeletedRows);
      },
      increment,
      transaction: (fn) =>
        // A transaction cannot start inside another.
        k.isTransaction ? fn(driver(k)) : k.transaction().execute((tx) => fn(driver(tx))),
    };
  }

  const adapter = createAdapter({
    driver: driver(db),
    // SQLite has no date or boolean type. JSON is stored as text everywhere.
    capabilities: { dates: provider !== "sqlite", booleans: provider !== "sqlite" },
  });
  return Object.assign(adapter, { kysely: db, provider, tables }) as KyselyAdapter;
}
