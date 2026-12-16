import { AuthError } from "@yourscope/auth-core";
import type {
  Account,
  Collection,
  DatabaseAdapter,
  Fields,
  Session,
  User,
  VerificationToken,
} from "@yourscope/auth-core";

/** The part of a Prisma model that the adapter uses. */
interface Delegate {
  create(args: { data: Fields }): Promise<Fields>;
  findFirst(args: { where: Fields }): Promise<Fields | null>;
  findMany(args: { where: Fields }): Promise<Fields[]>;
  update(args: { where: Fields; data: Fields }): Promise<Fields>;
  updateMany(args: { where: Fields; data: Fields }): Promise<{ count: number }>;
  deleteMany(args: { where: Fields }): Promise<{ count: number }>;
}

interface Client {
  [model: string]: Delegate;
}

interface TransactionalClient {
  $transaction?<T>(fn: (tx: object) => Promise<T>): Promise<T>;
}

/** Options for `prismaAdapter`. */
export interface PrismaAdapterOptions {
  /**
   * Your client's property for each model, if you renamed them in your schema. For example,
   * `{ user: "authUser" }` for `model AuthUser`.
   */
  models?: Partial<Record<"user" | "account" | "session" | "verificationToken", string>>;
}

/** Runs a query, translating the Prisma errors the library needs to recognise. */
async function run<T>(query: Promise<unknown>): Promise<T> {
  try {
    return (await query) as T;
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (code === "P2002") throw new AuthError("CONFLICT");
    if (code === "P2025") throw new AuthError("NOT_FOUND");
    throw error;
  }
}

const encodeSession = (data: Partial<Session>): Fields =>
  data.amr ? { ...data, amr: JSON.stringify(data.amr) } : { ...data };

const decodeSession = (row: Fields | null): Session | null =>
  row && ({ ...row, amr: JSON.parse(row.amr as string) as string[] } as unknown as Session);

/**
 * Stores users and sessions with Prisma. Copy the models from this package's `schema.prisma`
 * into your own schema first.
 *
 * @example
 * ```ts
 * createAuth({ ..., adapter: prismaAdapter(prisma) });
 * ```
 */
export function prismaAdapter(prisma: object, options: PrismaAdapterOptions = {}): DatabaseAdapter {
  const client = prisma as Client;
  const names: Record<string, string | undefined> = options.models ?? {};
  const model = (name: string): Delegate => {
    const property = names[name] ?? name;
    const delegate = client[property];
    if (!delegate) {
      throw new AuthError("CONFIG_ERROR", `The Prisma client has no model "${property}".`);
    }
    return delegate;
  };
  const first = <T>(name: string, where: Fields) => run<T | null>(model(name).findFirst({ where }));

  const adapter: DatabaseAdapter = {
    createUser: (data) => run(model("user").create({ data })),
    getUserById: (id) => first("user", { id }),
    getUserByEmail: (email) => first("user", { email }),
    getUserByField: (field, value) => first("user", { [field]: value }),
    updateUser: (id, data) => run<User & Fields>(model("user").update({ where: { id }, data })),
    async deleteUser(id) {
      await run(model("user").deleteMany({ where: { id } }));
    },

    linkAccount: (data) => run(model("account").create({ data })),
    getAccount: (providerId, accountId) => first("account", { providerId, accountId }),
    listAccounts: (userId) => run(model("account").findMany({ where: { userId } })),
    updateAccount: (id, data) =>
      run<Account & Fields>(model("account").update({ where: { id }, data })),
    async unlinkAccount(id) {
      await run(model("account").deleteMany({ where: { id } }));
    },

    createSession: async (data) =>
      decodeSession(await run(model("session").create({ data: encodeSession(data) })))!,
    getSession: async (id) => decodeSession(await first("session", { id })),
    getSessionByTokenHash: async (tokenHash) =>
      decodeSession(await first("session", { tokenHash })),
    updateSession: async (id, data) =>
      decodeSession(
        await run(model("session").update({ where: { id }, data: encodeSession(data) })),
      )!,
    async rotateSession(id, tokenHash, next) {
      // The hash in the WHERE clause makes this a compare-and-swap.
      const { count } = await run<{ count: number }>(
        model("session").updateMany({ where: { id, tokenHash }, data: { ...next } }),
      );
      return count === 1 ? decodeSession(await first("session", { id })) : null;
    },
    listSessions: async (userId) =>
      (await run<Fields[]>(model("session").findMany({ where: { userId } }))).map((row) =>
        decodeSession(row)!,
      ),
    async deleteSession(id) {
      await run(model("session").deleteMany({ where: { id } }));
    },
    async deleteUserSessions(userId, exceptId) {
      const where = exceptId ? { userId, id: { not: exceptId } } : { userId };
      return (await run<{ count: number }>(model("session").deleteMany({ where }))).count;
    },

    createVerificationToken: (data) =>
      run(model("verificationToken").create({ data: { ...data } })),
    getVerificationToken: (purpose, identifier) =>
      first("verificationToken", { purpose, identifier }),
    async useVerificationToken(purpose, tokenHash) {
      const token = await first<VerificationToken>("verificationToken", { purpose, tokenHash });
      if (!token) return null;
      // Only the caller whose delete removes the row gets to use the token.
      const { count } = await run<{ count: number }>(
        model("verificationToken").deleteMany({ where: { id: token.id } }),
      );
      return count === 1 ? token : null;
    },
    async deleteVerificationTokens(purpose, identifier) {
      await run(model("verificationToken").deleteMany({ where: { purpose, identifier } }));
    },

    async increment(name, id, field, by = 1) {
      const data = { [field]: { increment: by } };
      const row = await run<Fields>(model(name).update({ where: { id }, data }));
      return row[field] as number;
    },
    transaction(fn) {
      const { $transaction } = prisma as TransactionalClient;
      // Already inside a transaction: Prisma's transaction client cannot start another.
      if (!$transaction) return fn(adapter);
      return $transaction.call(prisma, (tx) => fn(prismaAdapter(tx, options))) as ReturnType<
        typeof fn
      >;
    },
    collection: <T extends Fields>(name: string): Collection<T> => ({
      create: (data) => run<T>(model(name).create({ data })),
      findOne: (where) => first<T>(name, where),
      findMany: (where) => run<T[]>(model(name).findMany({ where })),
      update: async (where, data) =>
        (await run<{ count: number }>(model(name).updateMany({ where, data }))).count,
      delete: async (where) =>
        (await run<{ count: number }>(model(name).deleteMany({ where }))).count,
    }),
  };
  return adapter;
}
