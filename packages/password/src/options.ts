import type { PublicUser } from "@yourscope/auth-core";
import type { PasswordEmails } from "./emails.js";
import type { PasswordHasher } from "./hashers.js";
import type { PasswordPolicy } from "./policy.js";

/** Options for the `password` plugin. */
export interface PasswordOptions {
  policy?: PasswordPolicy;
  /** Default: `argon2Hasher()`. */
  hasher?: PasswordHasher;
  /** Also accept these older hashes, upgrading each one when its owner signs in. */
  legacyHashers?: PasswordHasher[];
  /** Allow an optional username at sign-up, and signing in with it. Default: false. */
  username?: boolean;
  /**
   * Require a verified email address to sign in. Default: true.
   *
   * When false, sign-up has to reveal whether an email address is already registered.
   */
  requireEmailVerification?: boolean;
  /** Your page that posts the token to `/verify-email`. Default: `<baseURL>/verify-email`. */
  verifyEmailURL?: string;
  /** Your page that posts the token to `/reset-password`. Default: `<baseURL>/reset-password`. */
  resetPasswordURL?: string;
  /** Seconds. Default: 24 hours. */
  verifyEmailTTL?: number;
  /** Seconds. Default: 1 hour. */
  resetPasswordTTL?: number;
  /** Temporary lock after repeated wrong passwords, or false to turn it off. */
  lockout?:
    | false
    | {
        /** Default: 5. */
        maxAttempts?: number;
        /** Seconds. Default: 15 minutes. */
        duration?: number;
        /** For example, to warn the user by email. */
        onLockout?(event: { user: PublicUser; lockedUntil: Date }): unknown;
      };
  emails?: Partial<PasswordEmails>;
}
