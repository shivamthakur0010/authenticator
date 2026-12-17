import type { AuthSchema, FieldDef, TableSchema } from "@authkit-js/core";
import {
  DummyDriver,
  Kysely,
  MysqlAdapter,
  MysqlIntrospector,
  MysqlQueryCompiler,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from "kysely";
import type { ColumnDataType, Compilable, Expression } from "kysely";
import type { AnyKysely, KyselyAdapter } from "./index.js";
import { tableName } from "./names.js";
import type { Provider, TableNames } from "./names.js";

/** Columns MySQL must store as VARCHAR, because it cannot index TEXT. */
function isKey(table: TableSchema, name: string, def: FieldDef): boolean {
  return (
    name === "id" ||
    !!def.unique ||
    !!def.index ||
    !!def.references ||
    [...table.unique, ...table.indexes].some((group) => group.includes(name))
  );
}

function columnType(
  provider: Provider,
  table: TableSchema,
  name: string,
  def: FieldDef,
): ColumnDataType | Expression<unknown> {
  switch (def.type) {
    case "number":
      return "integer";
    case "boolean":
      return provider === "sqlite" ? "integer" : "boolean";
    case "date":
      return provider === "postgres"
        ? "timestamptz"
        : provider === "mysql"
          ? "datetime(3)"
          : "text";
    case "string":
      return provider === "mysql" && isKey(table, name, def) ? "varchar(255)" : "text";
    case "json":
      return "text";
  }
}

/** Puts tables that others refer to first. */
function ordered(schema: AuthSchema): [string, TableSchema][] {
  const entries = Object.entries(schema);
  const refs = (t: TableSchema) =>
    Object.values(t.fields).flatMap((f) => (f.references ? [f.references.model] : []));
  return entries.sort(([a, ta], [b, tb]) =>
    refs(ta).includes(b) ? 1 : refs(tb).includes(a) ? -1 : 0,
  );
}

function statements(
  db: AnyKysely,
  provider: Provider,
  schema: AuthSchema,
  tables: TableNames,
  existing: Map<string, Set<string>>,
): Compilable[] {
  const result: Compilable[] = [];
  for (const [model, table] of ordered(schema)) {
    const name = tableName(tables, model);
    const present = existing.get(name);
    const column = (fieldName: string, def: FieldDef) =>
      [fieldName, columnType(provider, table, fieldName, def)] as const;
    const indexes: string[][] = [
      ...Object.entries(table.fields)
        .filter(([, def]) => def.index)
        .map(([field]) => [field]),
      ...table.indexes,
    ];

    if (!present) {
      let create = db.schema.createTable(name).ifNotExists();
      for (const [fieldName, def] of Object.entries(table.fields)) {
        const [col, type] = column(fieldName, def);
        create = create.addColumn(col, type, (c) => {
          if (col === "id") c = c.primaryKey();
          if (def.required || col === "id") c = c.notNull();
          if (def.unique) c = c.unique();
          return c;
        });
      }
      // Table-level, because MySQL silently ignores REFERENCES on a column.
      for (const [fieldName, def] of Object.entries(table.fields)) {
        if (!def.references) continue;
        const { model: target, field, onDelete = "cascade" } = def.references;
        create = create.addForeignKeyConstraint(
          `${name}_${fieldName}_fkey`,
          [fieldName] as never,
          tableName(tables, target),
          [field],
          (fk) => fk.onDelete(onDelete),
        );
      }
      for (const group of table.unique) {
        create = create.addUniqueConstraint(`${name}_${group.join("_")}_key`, group as never);
      }
      result.push(create);
      for (const group of indexes) {
        let index = db.schema
          .createIndex(`${name}_${group.join("_")}_idx`)
          .on(name)
          .columns(group);
        // MySQL has no IF NOT EXISTS for indexes; the table is new, so none exist yet.
        if (provider !== "mysql") index = index.ifNotExists();
        result.push(index);
      }
      continue;
    }

    // The table exists: add columns that plugins introduced since.
    for (const [fieldName, def] of Object.entries(table.fields)) {
      if (present.has(fieldName)) continue;
      const [col, type] = column(fieldName, def);
      // Nullable, because existing rows have no value.
      result.push(db.schema.alterTable(name).addColumn(col, type));
      // A separate index, because SQLite cannot add a UNIQUE column.
      if (def.unique) {
        result.push(db.schema.createIndex(`${name}_${col}_key`).on(name).column(col).unique());
      }
    }
  }
  return result;
}

/**
 * Creates any missing tables, indexes and columns. Safe to run on every start. Call it after
 * `createAuth`, which tells the adapter about plugin columns.
 */
export async function migrate(adapter: KyselyAdapter): Promise<void> {
  const db = adapter.kysely;
  const existing = new Map(
    (await db.introspection.getTables()).map((t) => [
      t.name,
      new Set(t.columns.map((c) => c.name)),
    ]),
  );
  for (const statement of statements(
    db,
    adapter.provider,
    adapter.schema,
    adapter.tables,
    existing,
  )) {
    await db.executeQuery(statement.compile());
  }
}

/** The CREATE statements for a schema, as SQL text you can review or run yourself. */
export function schemaSQL(
  schema: AuthSchema,
  provider: Provider,
  options: { tables?: TableNames } = {},
): string {
  const dialect = {
    postgres: {
      createAdapter: () => new PostgresAdapter(),
      createIntrospector: (k: AnyKysely) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
    mysql: {
      createAdapter: () => new MysqlAdapter(),
      createIntrospector: (k: AnyKysely) => new MysqlIntrospector(k),
      createQueryCompiler: () => new MysqlQueryCompiler(),
    },
    sqlite: {
      createAdapter: () => new SqliteAdapter(),
      createIntrospector: (k: AnyKysely) => new SqliteIntrospector(k),
      createQueryCompiler: () => new SqliteQueryCompiler(),
    },
  }[provider];
  // Compiles SQL without connecting to anything.
  const db: AnyKysely = new Kysely({
    dialect: { ...dialect, createDriver: () => new DummyDriver() },
  });
  return statements(db, provider, schema, options.tables ?? {}, new Map())
    .map((s) => `${s.compile().sql};`)
    .join("\n\n");
}
