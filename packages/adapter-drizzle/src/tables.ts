import type { AuthSchema, FieldDef, TableSchema } from "@authkit-js/core";
import * as my from "drizzle-orm/mysql-core";
import * as pg from "drizzle-orm/pg-core";
import * as lite from "drizzle-orm/sqlite-core";

/** A database that Drizzle supports. */
export type Provider = "pg" | "mysql" | "sqlite";

/** A Drizzle table built for one model. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTable = any;

/** Your table name for each model, where it differs. */
export type TableNames = Partial<Record<string, string>>;

const isKey = (table: TableSchema, name: string, def: FieldDef) =>
  name === "id" ||
  !!def.unique ||
  !!def.index ||
  !!def.references ||
  [...table.unique, ...table.indexes].some((group) => group.includes(name));

function column(provider: Provider, table: TableSchema, name: string, def: FieldDef) {
  switch (provider) {
    case "pg":
      return {
        string: () => pg.text(name),
        number: () => pg.integer(name),
        boolean: () => pg.boolean(name),
        date: () => pg.timestamp(name, { withTimezone: true, mode: "date", precision: 3 }),
        json: () => pg.text(name),
      }[def.type]();
    case "mysql":
      return {
        // MySQL cannot index TEXT.
        string: () => (isKey(table, name, def) ? my.varchar(name, { length: 255 }) : my.text(name)),
        number: () => my.int(name),
        boolean: () => my.boolean(name),
        date: () => my.datetime(name, { mode: "date", fsp: 3 }),
        json: () => my.text(name),
      }[def.type]();
    case "sqlite":
      return {
        string: () => lite.text(name),
        number: () => lite.integer(name, { mode: "number" }),
        boolean: () => lite.integer(name, { mode: "boolean" }),
        date: () => lite.integer(name, { mode: "timestamp_ms" }),
        json: () => lite.text(name),
      }[def.type]();
  }
}

/**
 * Builds Drizzle tables for every model in a schema. Export them from your Drizzle schema file
 * so that `drizzle-kit` creates them.
 *
 * @example
 * ```ts
 * // db/auth-schema.ts
 * export const { user, account, session, verificationToken } = authTables("pg", auth.schema);
 * ```
 */
export function authTables(
  provider: Provider,
  schema: AuthSchema,
  options: { tables?: TableNames } = {},
): Record<string, AnyTable> {
  const result: Record<string, AnyTable> = {};
  const define = { pg: pg.pgTable, mysql: my.mysqlTable, sqlite: lite.sqliteTable }[provider];
  const index = { pg: pg.index, mysql: my.index, sqlite: lite.index }[provider];
  const uniqueIndex = { pg: pg.uniqueIndex, mysql: my.uniqueIndex, sqlite: lite.uniqueIndex }[
    provider
  ];

  for (const [model, table] of Object.entries(schema)) {
    const name = options.tables?.[model] ?? model;
    const columns: Record<string, AnyTable> = {};
    for (const [field, def] of Object.entries(table.fields)) {
      let c: AnyTable = column(provider, table, field, def);
      if (field === "id") c = c.primaryKey();
      else if (def.required) c = c.notNull();
      if (def.unique) c = c.unique();
      if (def.references) {
        const { model: target, field: targetField, onDelete = "cascade" } = def.references;
        c = c.references(() => result[target][targetField], { onDelete });
      }
      columns[field] = c;
    }
    const indexes = [
      ...Object.entries(table.fields)
        .filter(([, def]) => def.index)
        .map(([field]) => [field]),
      ...table.indexes,
    ];
    result[model] = (define as AnyTable)(name, columns, (t: AnyTable) => [
      ...table.unique.map((group) =>
        (uniqueIndex as AnyTable)(`${name}_${group.join("_")}_key`).on(...group.map((f) => t[f])),
      ),
      ...indexes.map((group) =>
        (index as AnyTable)(`${name}_${group.join("_")}_idx`).on(...group.map((f) => t[f])),
      ),
    ]);
  }
  return result;
}
