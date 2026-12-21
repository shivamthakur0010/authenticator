import type { AuthSchema, FieldDef, TableSchema } from "@authkit-js/core";
import { DataTypes } from "sequelize";
import type { ModelAttributeColumnOptions, ModelStatic, Model, Sequelize } from "sequelize";

/** Your table name for each model, where it differs. */
export type TableNames = Partial<Record<string, string>>;

/** The models built by `defineAuthModels`, keyed by the library's model name. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AuthModels = Record<string, ModelStatic<Model<any, any>>>;

const isKey = (table: TableSchema, name: string, def: FieldDef) =>
  name === "id" ||
  !!def.unique ||
  !!def.index ||
  !!def.references ||
  [...table.unique, ...table.indexes].some((group) => group.includes(name));

function columnType(dialect: string, type: FieldDef["type"], key: boolean) {
  switch (type) {
    case "string":
      // MySQL cannot index TEXT.
      return key && dialect !== "postgres" ? DataTypes.STRING(255) : DataTypes.TEXT;
    case "json":
      return DataTypes.TEXT;
    case "number":
      return DataTypes.INTEGER;
    case "boolean":
      return DataTypes.BOOLEAN;
    case "date":
      return DataTypes.DATE(3);
  }
}

/**
 * Defines a Sequelize model for every model in a schema. `sequelizeAdapter` does this for you;
 * call it yourself to create the tables with `sequelize.sync()` in a separate script.
 *
 * The models are named `authkit_user` and so on, to keep them apart from yours.
 */
export function defineAuthModels(
  sequelize: Sequelize,
  schema: AuthSchema,
  options: { tables?: TableNames } = {},
): AuthModels {
  const tableName = (model: string) => options.tables?.[model] ?? model;
  const models: AuthModels = {};
  for (const [model, table] of Object.entries(schema)) {
    const fields = Object.entries(table.fields);
    const name = tableName(model);
    const attributes = fields.map(([field, def]): [string, ModelAttributeColumnOptions] => [
      field,
      {
        type: columnType(sequelize.getDialect(), def.type, isKey(table, field, def)),
        // Set, so that the `underscored` option cannot rename the column.
        field,
        primaryKey: field === "id",
        allowNull: field !== "id" && !def.required,
        ...(def.references
          ? {
              references: { model: tableName(def.references.model), key: def.references.field },
              onDelete: def.references.onDelete === "set null" ? "SET NULL" : "CASCADE",
            }
          : {}),
      },
    ]);
    const indexes = [
      ...fields.filter(([, def]) => def.index).map(([field]) => [field]),
      ...table.indexes,
    ];
    const uniques = [
      ...fields.filter(([, def]) => def.unique).map(([field]) => [field]),
      ...table.unique,
    ];
    models[model] = sequelize.define(`authkit_${model}`, Object.fromEntries(attributes), {
      tableName: name,
      timestamps: false,
      paranoid: false,
      version: false,
      indexes: [
        ...indexes.map((group) => ({ name: `${name}_${group.join("_")}_idx`, fields: group })),
        ...uniques.map((group) => ({
          name: `${name}_${group.join("_")}_key`,
          fields: group,
          unique: true,
        })),
      ],
    });
  }
  return models;
}
