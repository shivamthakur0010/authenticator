import type { AuthSchema, FieldDef, TableSchema } from "@authkit-js/core";
import { EntitySchema } from "typeorm";
import type { EntitySchemaColumnOptions } from "typeorm";

/** A kind of database that the adapter supports. */
export type Provider = "postgres" | "mysql" | "sqlite";

/** Your table name for each model, where it differs. */
export type TableNames = Partial<Record<string, string>>;

/** The prefix keeps these apart from entities of yours, such as `User`. */
export const entityName = (model: string) => `authkit_${model}`;

const isKey = (table: TableSchema, name: string, def: FieldDef) =>
  name === "id" ||
  !!def.unique ||
  !!def.index ||
  !!def.references ||
  [...table.unique, ...table.indexes].some((group) => group.includes(name));

function columnType(
  provider: Provider,
  type: FieldDef["type"],
  key: boolean,
): Pick<EntitySchemaColumnOptions, "type" | "length" | "precision"> {
  switch (type) {
    case "string":
      // MySQL cannot index TEXT.
      return provider === "mysql" && key ? { type: "varchar", length: 255 } : { type: "text" };
    case "json":
      return { type: "text" };
    case "number":
      return { type: provider === "mysql" ? "int" : "integer" };
    case "boolean":
      return { type: "boolean" };
    case "date":
      if (provider === "sqlite") return { type: "datetime" };
      return { type: provider === "postgres" ? "timestamptz" : "datetime", precision: 3 };
  }
}

/**
 * Builds a TypeORM entity for every model in a schema. Add them to `entities` in your
 * `DataSource`, so that your migrations create the tables.
 *
 * @example
 * ```ts
 * new DataSource({ type: "postgres", entities: [...authEntities("postgres", schema)] });
 * ```
 */
export function authEntities(
  provider: Provider,
  schema: AuthSchema,
  options: { tables?: TableNames } = {},
): EntitySchema[] {
  return Object.entries(schema).map(([model, table]) => {
    const tableName = options.tables?.[model] ?? model;
    const fields = Object.entries(table.fields);
    const indexes = [
      ...fields.filter(([, def]) => def.index).map(([field]) => [field]),
      ...table.indexes,
    ];
    const uniques = [
      ...fields.filter(([, def]) => def.unique).map(([field]) => [field]),
      ...table.unique,
    ];
    return new EntitySchema({
      name: entityName(model),
      tableName,
      columns: Object.fromEntries(
        fields.map(([field, def]) => [
          field,
          {
            ...columnType(provider, def.type, isKey(table, field, def)),
            // Set, so that a naming strategy cannot give the tables different columns.
            name: field,
            primary: field === "id",
            nullable: field !== "id" && !def.required,
          },
        ]),
      ),
      indices: [
        ...indexes.map((columns) => ({ name: `${tableName}_${columns.join("_")}_idx`, columns })),
        ...uniques.map((columns) => ({
          name: `${tableName}_${columns.join("_")}_key`,
          columns,
          unique: true,
        })),
      ],
      foreignKeys: fields.flatMap(([field, { references }]) =>
        references
          ? [
              {
                target: entityName(references.model),
                columnNames: [field],
                referencedColumnNames: [references.field],
                onDelete: references.onDelete === "set null" ? "SET NULL" : "CASCADE",
              },
            ]
          : [],
      ),
    });
  });
}
