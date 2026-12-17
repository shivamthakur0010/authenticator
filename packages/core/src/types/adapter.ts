import type { AuthSchema } from "../schema.js";
import type {
  Account,
  Fields,
  NewAccount,
  NewSession,
  NewUser,
  NewVerificationToken,
  Session,
  User,
  VerificationToken,
} from "./models.js";

/** The columns changed when a refresh token is rotated. */
export type SessionRotation = Pick<
  Session,
  "tokenHash" | "previousTokenHash" | "rotatedAt" | "expiresAt"
>;

/** Simple access to a table owned by a plugin. */
export interface Collection<T extends Fields> {
  create(data: T): Promise<T>;
  findOne(where: Partial<T>): Promise<T | null>;
  findMany(where: Partial<T>): Promise<T[]>;
  /** Returns how many rows changed. */
  update(where: Partial<T>, data: Partial<T>): Promise<number>;
  /** Returns how many rows were deleted. */
  delete(where: Partial<T>): Promise<number>;
}

/**
 * Storage used by the library. Implement this to support another database.
 *
 * Writes that break a unique constraint must throw `new AuthError("CONFLICT")`.
 */
export interface DatabaseAdapter {
  createUser(data: NewUser): Promise<User & Fields>;
  getUserById(id: string): Promise<(User & Fields) | null>;
  getUserByEmail(email: string): Promise<(User & Fields) | null>;
  /** Looks a user up by a unique plugin field, such as `username`. */
  getUserByField(field: string, value: string): Promise<(User & Fields) | null>;
  updateUser(id: string, data: Partial<User> & Fields): Promise<User & Fields>;
  /** Also deletes the user's accounts, sessions and tokens. */
  deleteUser(id: string): Promise<void>;

  linkAccount(data: NewAccount): Promise<Account & Fields>;
  getAccount(providerId: string, accountId: string): Promise<(Account & Fields) | null>;
  listAccounts(userId: string): Promise<(Account & Fields)[]>;
  updateAccount(id: string, data: Fields): Promise<Account & Fields>;
  unlinkAccount(id: string): Promise<void>;

  createSession(data: NewSession): Promise<Session>;
  getSession(id: string): Promise<Session | null>;
  getSessionByTokenHash(hash: string): Promise<Session | null>;
  updateSession(id: string, data: Partial<Session>): Promise<Session>;
  /** Atomic compare-and-swap. Null when `expectedHash` is no longer current. */
  rotateSession(id: string, expectedHash: string, next: SessionRotation): Promise<Session | null>;
  listSessions(userId: string): Promise<Session[]>;
  /** Must not throw when the session is already gone. */
  deleteSession(id: string): Promise<void>;
  /** Returns how many sessions were deleted. */
  deleteUserSessions(userId: string, exceptId?: string): Promise<number>;

  createVerificationToken(data: NewVerificationToken): Promise<VerificationToken>;
  getVerificationToken(purpose: string, identifier: string): Promise<VerificationToken | null>;
  /** Finds and deletes atomically: of two concurrent calls, only one gets the token. */
  useVerificationToken(purpose: string, tokenHash: string): Promise<VerificationToken | null>;
  deleteVerificationTokens(purpose: string, identifier: string): Promise<void>;

  /** Atomically adds `by` (default 1) to a numeric column and returns the new value. */
  increment(model: string, id: string, field: string, by?: number): Promise<number>;
  /** Runs `fn` so that either all of its writes happen or none do. */
  transaction<T>(fn: (tx: DatabaseAdapter) => Promise<T>): Promise<T>;
  /** Access to a table declared by a plugin. */
  collection<T extends Fields>(model: string): Collection<T>;
  /** Called by `createAuth` with every table and column, including those of plugins. */
  useSchema?(schema: AuthSchema): void;
}
