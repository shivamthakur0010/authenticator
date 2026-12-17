import { AuthError } from "./errors.js";
import type { AnyAuthPlugin, FieldDef } from "./types/plugin.js";

/** One table: its columns, plus constraints that span several columns. */
export interface TableSchema {
  /** Every table has a string `id` primary key. */
  fields: Record<string, FieldDef>;
  /** Groups of columns that must be unique together. */
  unique: string[][];
  /** Groups of columns to index together. */
  indexes: string[][];
}

/** Every table the library needs, keyed by model name. */
export type AuthSchema = Record<string, TableSchema>;

const id: FieldDef = { type: "string", required: true };
const createdAt: FieldDef = { type: "date", required: true };
const userId: FieldDef = {
  type: "string",
  required: true,
  index: true,
  references: { model: "user", field: "id", onDelete: "cascade" },
};

/** The four tables of the core, before plugins. */
function coreSchema(): AuthSchema {
  return {
    user: {
      fields: {
        id,
        email: { type: "string", unique: true },
        emailVerified: { type: "date" },
        name: { type: "string" },
        image: { type: "string" },
        createdAt,
        updatedAt: createdAt,
      },
      unique: [],
      indexes: [],
    },
    account: {
      fields: {
        id,
        userId,
        providerId: { type: "string", required: true },
        accountId: { type: "string", required: true },
        createdAt,
        updatedAt: createdAt,
      },
      unique: [["providerId", "accountId"]],
      indexes: [],
    },
    session: {
      fields: {
        id,
        userId,
        kind: { type: "string", required: true },
        tokenHash: { type: "string", required: true, unique: true },
        previousTokenHash: { type: "string" },
        rotatedAt: { type: "date" },
        amr: { type: "json", required: true },
        expiresAt: { type: "date", required: true, index: true },
        createdAt,
        ipAddress: { type: "string" },
        userAgent: { type: "string" },
      },
      unique: [],
      indexes: [],
    },
    verificationToken: {
      fields: {
        id,
        purpose: { type: "string", required: true },
        identifier: { type: "string", required: true },
        userId: { ...userId, required: false },
        tokenHash: { type: "string", required: true, unique: true },
        attempts: { type: "number", required: true },
        expiresAt: { type: "date", required: true, index: true },
      },
      unique: [],
      indexes: [["purpose", "identifier"]],
    },
  };
}

/**
 * The full database schema: the core tables plus every plugin's columns and tables. Adapters
 * and the schema generator use it to create tables.
 */
export function resolveSchema(plugins: readonly AnyAuthPlugin[] = []): AuthSchema {
  const schema = coreSchema();
  for (const plugin of plugins) {
    for (const [model, fields] of Object.entries(plugin.schema?.extend ?? {})) {
      const table = schema[model]!;
      for (const [name, def] of Object.entries(fields ?? {})) {
        if (name in table.fields) {
          throw new AuthError("CONFIG_ERROR", `Plugin "${plugin.id}" redefines ${model}.${name}.`);
        }
        table.fields[name] = def;
      }
    }
    for (const [model, fields] of Object.entries(plugin.schema?.models ?? {})) {
      if (model in schema) {
        throw new AuthError("CONFIG_ERROR", `Plugin "${plugin.id}" redefines the ${model} table.`);
      }
      schema[model] = { fields: { id, ...fields }, unique: [], indexes: [] };
    }
  }
  return schema;
}

/** Recognises a broken unique constraint, from any common database driver or ORM. */
export function isUniqueViolation(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) return false;
  const e = error as Record<string, unknown>;
  if (
    e.code === "23505" || // Postgres, PGlite
    e.code === "ER_DUP_ENTRY" || // MySQL
    e.errno === 1062 ||
    e.code === 11000 || // MongoDB
    e.code === "P2002" || // Prisma
    e.code === "SQLITE_CONSTRAINT_UNIQUE" ||
    e.code === "SQLITE_CONSTRAINT_PRIMARYKEY" ||
    e.name === "SequelizeUniqueConstraintError" ||
    (typeof e.message === "string" &&
      /UNIQUE constraint failed|duplicate key|Duplicate entry/i.test(e.message))
  ) {
    return true;
  }
  // ORMs wrap the driver's error.
  return ["cause", "driverError", "original", "parent"].some((key) =>
    isUniqueViolation(e[key], depth + 1),
  );
}
