import { AuthError } from "@yourscope/auth-core";

/** Hashes and checks passwords. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
  /** Whether this hasher created the hash. */
  supports(hash: string): boolean;
  /** Whether the hash uses outdated settings and should be replaced at the next sign-in. */
  needsRehash(hash: string): boolean;
}

/** Cost settings for argon2id. */
export interface Argon2Options {
  /** KiB. Default: 19456 (19 MiB). */
  memoryCost?: number;
  /** Default: 2. */
  timeCost?: number;
  /** Default: 1. */
  parallelism?: number;
}

/** argon2id, the recommended default. It is native code, so it needs Node.js, Bun or Deno. */
export function argon2Hasher(options: Argon2Options = {}): PasswordHasher {
  const { memoryCost = 19_456, timeCost = 2, parallelism = 1 } = options;
  // Loaded on first use, so edge apps with another hasher never touch the native module.
  const load = () => import("@node-rs/argon2");
  return {
    // The library's default algorithm is argon2id.
    hash: async (password) => (await load()).hash(password, { memoryCost, timeCost, parallelism }),
    verify: async (hash, password) => (await load()).verify(hash, password),
    supports: (hash) => hash.startsWith("$argon2id$"),
    needsRehash: (hash) => !hash.includes(`$m=${memoryCost},t=${timeCost},p=${parallelism}$`),
  };
}

/** bcrypt in pure JavaScript. It runs anywhere, but only accepts passwords up to 72 bytes. */
export function bcryptHasher(options: { cost?: number } = {}): PasswordHasher {
  const { cost = 12 } = options;
  const load = async () => (await import("bcryptjs")).default;
  return {
    async hash(password) {
      // bcrypt silently ignores anything past 72 bytes.
      if (new TextEncoder().encode(password).length > 72) {
        throw new AuthError("WEAK_PASSWORD", "The password is too long.");
      }
      return (await load()).hash(password, cost);
    },
    verify: async (hash, password) => (await load()).compare(password, hash),
    supports: (hash) => /^\$2[aby]\$/.test(hash),
    needsRehash: (hash) => Number(hash.split("$")[2]) !== cost,
  };
}
