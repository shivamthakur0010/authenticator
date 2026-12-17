import { AuthError } from "../errors.js";
import type { Collection, DatabaseAdapter } from "../types/adapter.js";
import type { Account, Fields, Session, User, VerificationToken } from "../types/models.js";

type Row = Fields;

/** Columns that must be unique, per table. Null values never clash. */
const UNIQUE: Record<string, string[][]> = {
  user: [["id"], ["email"], ["username"]],
  account: [["id"], ["providerId", "accountId"]],
  session: [["id"], ["tokenHash"]],
  verificationToken: [["id"], ["tokenHash"]],
};

/**
 * Keeps everything in memory, for tests and local development. Data is lost on restart.
 *
 * Transactions roll back on error, but are not isolated from concurrent calls.
 */
export function memoryAdapter(): DatabaseAdapter {
  let tables = new Map<string, Row[]>();

  const table = (model: string): Row[] => {
    let rows = tables.get(model);
    if (!rows) tables.set(model, (rows = []));
    return rows;
  };
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  // Rows are copied in and out so that callers cannot change stored data.
  const find = <T>(model: string, where: Row): T | null => {
    const row = table(model).find((r) => matches(r, where));
    return row ? (structuredClone(row) as T) : null;
  };
  const filter = <T>(model: string, where: Row): T[] =>
    table(model)
      .filter((r) => matches(r, where))
      .map((r) => structuredClone(r) as T);
  const assertUnique = (model: string, row: Row, self?: Row) => {
    for (const fields of UNIQUE[model] ?? []) {
      if (fields.some((f) => row[f] === null || row[f] === undefined)) continue;
      if (table(model).some((r) => r !== self && fields.every((f) => r[f] === row[f]))) {
        throw new AuthError("CONFLICT");
      }
    }
  };
  const insert = <T>(model: string, data: object): T => {
    const row = structuredClone(data) as Row;
    assertUnique(model, row);
    table(model).push(row);
    return structuredClone(row) as T;
  };
  const update = <T>(model: string, where: Row, data: object): T | null => {
    const row = table(model).find((r) => matches(r, where));
    if (!row) return null;
    const next = { ...row, ...structuredClone(data) };
    assertUnique(model, next, row);
    Object.assign(row, next);
    return structuredClone(row) as T;
  };
  const remove = (model: string, where: (row: Row) => boolean): number => {
    const rows = table(model);
    const kept = rows.filter((r) => !where(r));
    tables.set(model, kept);
    return rows.length - kept.length;
  };
  const found = <T>(row: T | null): T => {
    if (!row) throw new AuthError("NOT_FOUND");
    return row;
  };

  const adapter: DatabaseAdapter = {
    createUser: async (data) => insert("user", data),
    getUserById: async (id) => find("user", { id }),
    getUserByEmail: async (email) => find("user", { email }),
    getUserByField: async (field, value) => find("user", { [field]: value }),
    updateUser: async (id, data) =>
      found(update<User & Fields>("user", { id }, { ...data, updatedAt: new Date() })),
    async deleteUser(id) {
      remove("user", (r) => r.id === id);
      for (const model of ["account", "session", "verificationToken"]) {
        remove(model, (r) => r.userId === id);
      }
    },

    linkAccount: async (data) => insert("account", data),
    getAccount: async (providerId, accountId) => find("account", { providerId, accountId }),
    listAccounts: async (userId) => filter("account", { userId }),
    updateAccount: async (id, data) =>
      found(update<Account & Fields>("account", { id }, { ...data, updatedAt: new Date() })),
    async unlinkAccount(id) {
      remove("account", (r) => r.id === id);
    },

    createSession: async (data) => insert("session", data),
    getSession: async (id) => find("session", { id }),
    getSessionByTokenHash: async (tokenHash) => find("session", { tokenHash }),
    updateSession: async (id, data) => found(update<Session>("session", { id }, data)),
    rotateSession: async (id, tokenHash, next) => update("session", { id, tokenHash }, next),
    listSessions: async (userId) => filter("session", { userId }),
    async deleteSession(id) {
      remove("session", (r) => r.id === id);
    },
    deleteUserSessions: async (userId, exceptId) =>
      remove("session", (r) => r.userId === userId && r.id !== exceptId),

    createVerificationToken: async (data) => insert("verificationToken", data),
    getVerificationToken: async (purpose, identifier) =>
      find("verificationToken", { purpose, identifier }),
    async useVerificationToken(purpose, tokenHash) {
      const token = find<VerificationToken>("verificationToken", { purpose, tokenHash });
      if (token) remove("verificationToken", (r) => r.id === token.id);
      return token;
    },
    async deleteVerificationTokens(purpose, identifier) {
      remove("verificationToken", (r) => r.purpose === purpose && r.identifier === identifier);
    },

    async increment(model, id, field, by = 1) {
      const row = table(model).find((r) => r.id === id);
      if (!row) throw new AuthError("NOT_FOUND");
      const value = ((row[field] as number | undefined) ?? 0) + by;
      row[field] = value;
      return value;
    },
    async transaction(fn) {
      const snapshot = structuredClone(tables);
      try {
        return await fn(adapter);
      } catch (error) {
        tables = snapshot;
        throw error;
      }
    },
    collection: <T extends Fields>(model: string): Collection<T> => ({
      create: async (data) => insert<T>(model, data),
      findOne: async (where) => find<T>(model, where),
      findMany: async (where) => filter<T>(model, where),
      async update(where, data) {
        const rows = table(model).filter((r) => matches(r, where));
        for (const row of rows) Object.assign(row, structuredClone(data));
        return rows.length;
      },
      delete: async (where) => remove(model, (r) => matches(r, where)),
    }),
  };
  return adapter;
}
