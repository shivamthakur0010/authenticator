import { AuthError, createAdapter, resolveSchema } from "@authkit-js/core";
import type { AdapterDriver, AuthSchema, Condition, GenericAdapter } from "@authkit-js/core";
import { and, eq, is, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { MySqlDatabase } from "drizzle-orm/mysql-core";
import { PgDatabase } from "drizzle-orm/pg-core";
import { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import { authTables } from "./tables.js";
import type { AnyTable, Provider, TableNames } from "./tables.js";

export { authTables } from "./tables.js";
export type { Provider, TableNames } from "./tables.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any;

/** Options for `drizzleAdapter`. */
export interface DrizzleAdapterOptions {
  /** Your table names, if they differ from the model names, e.g. `{ user: "users" }`. */
  tables?: TableNames;
}

/** A Drizzle adapter. Its `tables` are the ones to give `drizzle-kit`. */
export interface DrizzleAdapter extends GenericAdapter {
  readonly provider: Provider;
  /** The Drizzle tables for the current schema. */
  readonly tables: Record<string, AnyTable>;
}

function detectProvider(db: AnyDb): Provider {
  if (is(db, PgDatabase)) return "pg";
  if (is(db, MySqlDatabase)) return "mysql";
  if (is(db, BaseSQLiteDatabase)) return "sqlite";
  throw new AuthError("CONFIG_ERROR", "drizzleAdapter needs a Drizzle database instance.");
}

/**
 * Stores data with Drizzle ORM, on Postgres, MySQL or SQLite. Create the tables with
 * `drizzle-kit`, using `authTables`.
 *
 * Transactions need an asynchronous driver. With `better-sqlite3`, which is synchronous, the
 * writes of a sign-up happen one after another instead; use `@libsql/client` to avoid that.
 *
 * @example
 * ```ts
 * const auth = createAuth({ ..., adapter: drizzleAdapter(db) });
 * ```
 */
export function drizzleAdapter(db: AnyDb, options: DrizzleAdapterOptions = {}): DrizzleAdapter {
  const provider = detectProvider(db);
  const state = { tables: authTables(provider, resolveSchema(), options) };
  const returning = provider !== "mysql";
  const transactions = !(provider === "sqlite" && db.resultKind === "sync");

  const table = (model: string) => {
    const t = state.tables[model];
    if (!t) throw new AuthError("CONFIG_ERROR", `No table for the "${model}" model.`);
    return t;
  };
  const filter = (t: AnyTable, where: Condition[]) =>
    and(
      ...where.map(({ field, op, value }) => {
        if (value === null) return op === "eq" ? isNull(t[field]) : isNotNull(t[field]);
        return op === "eq" ? eq(t[field], value) : ne(t[field], value);
      }),
    );
  /** Rows changed, from whichever result shape the driver returns. */
  const affected = (result: AnyDb): number =>
    Array.isArray(result) ? (result[0]?.affectedRows ?? 0) : 0;

  function driver(d: AnyDb): AdapterDriver {
    async function increment(model: string, id: string, field: string, by: number) {
      const t = table(model);
      const set = { [field]: sql`coalesce(${t[field]}, 0) + ${by}` };
      if (returning) {
        const [row] = await d.update(t).set(set).where(eq(t.id, id)).returning({ value: t[field] });
        return Number(row?.value);
      }
      // MySQL: read inside the transaction while the update holds the row lock.
      return d.transaction(async (tx: AnyDb) => {
        await tx.update(t).set(set).where(eq(t.id, id));
        const [row] = await tx.select({ value: t[field] }).from(t).where(eq(t.id, id));
        return Number(row?.value);
      });
    }

    return {
      async create(model, data) {
        await d.insert(table(model)).values(data);
      },
      async findOne(model, where) {
        const t = table(model);
        const [row] = await d.select().from(t).where(filter(t, where)).limit(1);
        return row ?? null;
      },
      findMany: (model, where) => {
        const t = table(model);
        return d.select().from(t).where(filter(t, where));
      },
      async update(model, where, data) {
        const t = table(model);
        const query = d.update(t).set(data).where(filter(t, where));
        return returning ? (await query.returning({ id: t.id })).length : affected(await query);
      },
      async delete(model, where) {
        const t = table(model);
        const query = d.delete(t).where(filter(t, where));
        return returning ? (await query.returning({ id: t.id })).length : affected(await query);
      },
      increment,
      ...(transactions
        ? { transaction: (fn) => d.transaction((tx: AnyDb) => fn(driver(tx))) }
        : {}),
    };
  }

  const adapter = createAdapter({ driver: driver(db) });
  const useSchema = adapter.useSchema.bind(adapter);
  return Object.assign(adapter, {
    provider,
    get tables() {
      return state.tables;
    },
    useSchema(schema: AuthSchema) {
      useSchema(schema);
      state.tables = authTables(provider, schema, options);
    },
  }) as DrizzleAdapter;
}
