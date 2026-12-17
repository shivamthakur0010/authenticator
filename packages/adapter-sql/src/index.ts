import { kyselyAdapter } from "@authkit-js/adapter-kysely";
import { AuthError } from "@authkit-js/core";
import type { KyselyAdapter, KyselyAdapterOptions } from "@authkit-js/adapter-kysely";
import { Kysely, MysqlDialect, PostgresDialect, SqliteDialect } from "kysely";
import type { MysqlPool, PostgresPool, SqliteDatabase } from "kysely";

export { migrate, schemaSQL } from "@authkit-js/adapter-kysely";
export type { KyselyAdapter as SqlAdapter, Provider } from "@authkit-js/adapter-kysely";

/** Your database driver. Give exactly one. */
export type SqlConnection =
  /** A `pg` Pool, or any pool with the same API (such as `@neondatabase/serverless`). */
  | { postgres: unknown }
  /** A `mysql2` pool, created with `timezone: "Z"`. */
  | { mysql: unknown }
  /** A `better-sqlite3` database. */
  | { sqlite: unknown };

/**
 * Stores data in Postgres, MySQL or SQLite through the driver you already use, with no ORM.
 * Create the tables with `migrate`, or with the SQL from `schemaSQL`.
 *
 * @example
 * ```ts
 * import pg from "pg";
 * const adapter = sqlAdapter({ postgres: new pg.Pool({ connectionString }) });
 * export const auth = createAuth({ ..., adapter });
 * await migrate(adapter);
 * ```
 */
export function sqlAdapter(
  connection: SqlConnection,
  options: KyselyAdapterOptions = {},
): KyselyAdapter {
  const given = ["postgres", "mysql", "sqlite"].filter((key) => key in connection);
  if (given.length !== 1) {
    throw new AuthError("CONFIG_ERROR", "Pass exactly one of `postgres`, `mysql` or `sqlite`.");
  }
  const dialect =
    "postgres" in connection
      ? new PostgresDialect({ pool: connection.postgres as PostgresPool })
      : "mysql" in connection
        ? new MysqlDialect({ pool: connection.mysql as MysqlPool })
        : new SqliteDialect({ database: connection.sqlite as SqliteDatabase });
  return kyselyAdapter(new Kysely({ dialect }), options);
}
