/** Extra, loosely typed columns (plugin fields or your own). */
export type Fields = Record<string, unknown>;

/** A value or a promise of it. */
export type Awaitable<T> = T | Promise<T>;

/** A person (or guest) who can sign in. */
export interface User {
  id: string;
  /** Lower-cased. Null for phone-only, web3 and guest users. */
  email: string | null;
  emailVerified: Date | null;
  name: string | null;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** One way of signing in. A user can have many. */
export interface Account {
  id: string;
  userId: string;
  /** For example "password" or "google". */
  providerId: string;
  /** The user's id at that provider. Unique together with `providerId`. */
  accountId: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A stored session. Only hashes of its secrets are kept. */
export interface Session {
  /** Safe to show to the user; it cannot be used to sign in. */
  id: string;
  userId: string;
  kind: "cookie" | "refresh";
  tokenHash: string;
  previousTokenHash: string | null;
  rotatedAt: Date | null;
  /** Authentication methods used, for example ["pwd"] or ["pwd", "otp"]. */
  amr: string[];
  expiresAt: Date;
  createdAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

/** A single-use token sent to a user, stored hashed. */
export interface VerificationToken {
  id: string;
  /** For example "verify-email". */
  purpose: string;
  /** What is being verified, such as an email address. */
  identifier: string;
  userId: string | null;
  tokenHash: string;
  attempts: number;
  expiresAt: Date;
}

export type NewUser = User & Fields;
export type NewAccount = Account & Fields;
export type NewSession = Session;
export type NewVerificationToken = VerificationToken;

/** A user as returned to clients: core fields plus public plugin fields. */
export type PublicUser = User & Fields;

/** A session without its token hashes. */
export type PublicSession = Omit<Session, "tokenHash" | "previousTokenHash" | "rotatedAt">;
