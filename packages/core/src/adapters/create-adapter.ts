import { AuthError } from "../errors.js";
import { isUniqueViolation as isUnique, resolveSchema } from "../schema.js";
import type { AuthSchema } from "../schema.js";
import type { Collection, DatabaseAdapter } from "../types/adapter.js";
import type { Account, Fields, Session, User, VerificationToken } from "../types/models.js";

/** A condition on one column. Conditions in a list must all hold. */
export interface Condition {
  field: string;
  /** Equals, or not equals. A null value means IS NULL or IS NOT NULL. */
  op: "eq" | "ne";
  value: unknown;
}

/**
 * The few operations a database must offer. `createAdapter` builds a complete, safe
 * `DatabaseAdapter` from them, so a new database needs only this.
 */
export interface AdapterDriver {
  create(model: string, data: Fields): Promise<void>;
  findOne(model: string, where: Condition[]): Promise<Fields | null>;
  findMany(model: string, where: Condition[]): Promise<Fields[]>;
  /** Returns how many rows matched. */
  update(model: string, where: Condition[], data: Fields): Promise<number>;
  /** Returns how many rows were deleted. */
  delete(model: string, where: Condition[]): Promise<number>;
  /**
   * Atomically adds `by` to a numeric column (treating null as 0) and returns the new value.
   * Two concurrent calls must never return the same value.
   */
  increment(model: string, id: string, field: string, by: number): Promise<number>;
  /** Runs `fn` in a transaction. Leave it out if the database has none. */
  transaction?<T>(fn: (driver: AdapterDriver) => Promise<T>): Promise<T>;
}

/** Types the database stores natively. Others are converted to text or numbers. */
export interface DriverCapabilities {
  /** Default: true. When false, dates are stored as ISO 8601 text. */
  dates?: boolean;
  /** Default: true. When false, booleans are stored as 1 and 0. */
  booleans?: boolean;
  /** Default: false. When false, JSON values are stored as text. */
  json?: boolean;
}

/** Options for `createAdapter`. */
export interface CreateAdapterOptions {
  driver: AdapterDriver;
  capabilities?: DriverCapabilities;
}

/** An adapter built by `createAdapter`. */
export interface GenericAdapter extends DatabaseAdapter {
  /** The schema used to convert values. `createAuth` sets it to include plugin columns. */
  readonly schema: AuthSchema;
  useSchema(schema: AuthSchema): void;
}

/**
 * Builds a complete database adapter from a few basic operations. Every adapter in this
 * project uses it, so the security-critical parts (single-use tokens, refresh-token rotation)
 * are written once.
 */
export function createAdapter({ driver, capabilities = {} }: CreateAdapterOptions): GenericAdapter {
  const state = { schema: resolveSchema() };
  const { dates = true, booleans = true, json = false } = capabilities;

  const fieldType = (model: string, field: string) => state.schema[model]?.fields[field]?.type;

  function encodeValue(type: string | undefined, value: unknown): unknown {
    if (value === null || value === undefined) return value;
    if (type === "date" && !dates && value instanceof Date) return value.toISOString();
    if (type === "boolean" && !booleans) return value ? 1 : 0;
    if (type === "json" && !json) return JSON.stringify(value);
    return value;
  }

  function decodeValue(type: string | undefined, value: unknown): unknown {
    if (value === null || value === undefined) return value === undefined ? undefined : null;
    switch (type) {
      case "date":
        return value instanceof Date ? value : new Date(value as string | number);
      case "boolean":
        return typeof value === "boolean" ? value : Boolean(Number(value));
      case "number":
        return typeof value === "number" ? value : Number(value);
      case "json":
        return typeof value === "string" ? JSON.parse(value) : value;
      default:
        return value;
    }
  }

  const encode = (model: string, data: object): Fields =>
    Object.fromEntries(
      Object.entries(data)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, encodeValue(fieldType(model, key), value)]),
    );

  const decode = <T>(model: string, row: Fields | null): T | null =>
    row &&
    (Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key, decodeValue(fieldType(model, key), value)]),
    ) as T);

  const where = (model: string, conditions: Record<string, unknown>, ne: Fields = {}) => [
    ...Object.entries(conditions).map(([field, value]) => ({
      field,
      op: "eq" as const,
      value: encodeValue(fieldType(model, field), value),
    })),
    ...Object.entries(ne).map(([field, value]) => ({
      field,
      op: "ne" as const,
      value: encodeValue(fieldType(model, field), value),
    })),
  ];

  /** Translates duplicate-key errors from any driver into `CONFLICT`. */
  async function guard<T>(promise: Promise<T>): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      if (isUnique(error)) throw new AuthError("CONFLICT");
      throw error;
    }
  }

  function build(db: AdapterDriver): GenericAdapter {
    async function insert<T>(model: string, data: object): Promise<T> {
      const row = encode(model, data);
      await guard(db.create(model, row));
      return decode<T>(model, row)!;
    }
    const findOne = async <T>(model: string, conditions: Fields) =>
      decode<T>(model, await db.findOne(model, where(model, conditions)));
    const findMany = async <T>(model: string, conditions: Fields, ne?: Fields) =>
      (await db.findMany(model, where(model, conditions, ne))).map((row) => decode<T>(model, row)!);
    async function updateById<T>(model: string, id: string, data: Fields): Promise<T> {
      const count = await guard(db.update(model, where(model, { id }), encode(model, data)));
      const row = count > 0 ? await findOne<T>(model, { id }) : null;
      if (!row) throw new AuthError("NOT_FOUND");
      return row;
    }
    const remove = (model: string, conditions: Fields, ne?: Fields) =>
      db.delete(model, where(model, conditions, ne));

    const adapter: GenericAdapter = {
      get schema() {
        return state.schema;
      },
      useSchema(schema) {
        state.schema = schema;
      },

      createUser: (data) => insert("user", data),
      getUserById: (id) => findOne("user", { id }),
      getUserByEmail: (email) => findOne("user", { email }),
      getUserByField: (field, value) => findOne("user", { [field]: value }),
      updateUser: (id, data) =>
        updateById<User & Fields>("user", id, { ...data, updatedAt: new Date() }),
      deleteUser: (id) =>
        adapter.transaction(async (tx) => {
          const self = tx as GenericAdapter & { remove: typeof remove };
          // Done here rather than left to foreign keys, which some databases lack.
          for (const model of ["session", "account", "verificationToken"]) {
            await self.remove(model, { userId: id });
          }
          await self.remove("user", { id });
        }),

      linkAccount: (data) => insert("account", data),
      getAccount: (providerId, accountId) => findOne("account", { providerId, accountId }),
      listAccounts: (userId) => findMany("account", { userId }),
      updateAccount: (id, data) =>
        updateById<Account & Fields>("account", id, { ...data, updatedAt: new Date() }),
      async unlinkAccount(id) {
        await remove("account", { id });
      },

      createSession: (data) => insert("session", data),
      getSession: (id) => findOne("session", { id }),
      getSessionByTokenHash: (tokenHash) => findOne("session", { tokenHash }),
      updateSession: (id, data) => updateById<Session>("session", id, data),
      async rotateSession(id, tokenHash, next) {
        // The old hash in the condition makes this a compare-and-swap.
        const count = await db.update(
          "session",
          where("session", { id, tokenHash }),
          encode("session", next),
        );
        return count === 1 ? findOne<Session>("session", { id }) : null;
      },
      listSessions: (userId) => findMany("session", { userId }),
      async deleteSession(id) {
        await remove("session", { id });
      },
      deleteUserSessions: (userId, exceptId) =>
        remove("session", { userId }, exceptId ? { id: exceptId } : {}),

      createVerificationToken: (data) => insert("verificationToken", data),
      getVerificationToken: (purpose, identifier) =>
        findOne("verificationToken", { purpose, identifier }),
      async useVerificationToken(purpose, tokenHash) {
        const token = await findOne<VerificationToken>("verificationToken", {
          purpose,
          tokenHash,
        });
        // Only the caller whose delete removes the row may use the token.
        if (!token || (await remove("verificationToken", { id: token.id })) !== 1) return null;
        return token;
      },
      async deleteVerificationTokens(purpose, identifier) {
        await remove("verificationToken", { purpose, identifier });
      },

      increment: (model, id, field, by = 1) => db.increment(model, id, field, by),
      transaction(fn) {
        if (!db.transaction) return fn(adapter);
        return db.transaction((tx) => fn(build(tx)));
      },
      collection: <T extends Fields>(model: string): Collection<T> => ({
        create: (data) => insert<T>(model, data),
        findOne: (conditions) => findOne<T>(model, conditions),
        findMany: (conditions) => findMany<T>(model, conditions),
        update: (conditions, data) =>
          guard(db.update(model, where(model, conditions), encode(model, data))),
        delete: (conditions) => remove(model, conditions),
      }),
    };
    return Object.assign(adapter, { remove });
  }

  return build(driver);
}
