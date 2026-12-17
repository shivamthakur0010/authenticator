/** The databases with their own SQL types. */
export type Provider = "postgres" | "mysql" | "sqlite";

/** Your table name for each model, where it differs. */
export type TableNames = Partial<Record<string, string>>;

export const tableName = (tables: TableNames, model: string) => tables[model] ?? model;
