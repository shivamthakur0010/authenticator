import { AuthError, isAuthError, normalizeEmail, randomToken } from "@yourscope/auth-core";
import type {
  Account,
  AuthContext,
  EmailMessage,
  Fields,
  PublicUser,
  SignInResult,
  User,
} from "@yourscope/auth-core";
import { defaultEmails } from "./emails.js";
import type { EmailContent } from "./emails.js";
import { argon2Hasher } from "./hashers.js";
import type { PasswordOptions } from "./options.js";
import { checkPolicy } from "./policy.js";

export const PROVIDER_ID = "password";
const VERIFY = "verify-email";
const RESET = "reset-password";
/** Per address, so that nobody can be flooded with email. */
const EMAIL_LIMIT = { window: 3600, max: 5 };

interface RequestInfo {
  /** Pass the incoming request, so the session records its browser and transport. */
  request?: Request;
  clientIp?: string | null;
}

export interface SignUpInput extends RequestInfo {
  email: string;
  password: string;
  /** Needs the `username` option. */
  username?: string;
  name?: string;
}

/** With email verification on, the result never shows whether the address was registered. */
export type SignUpResult = { status: "verification_required" } | SignInResult;

export interface SignInInput extends RequestInfo {
  /** Give either `email` or `username`. */
  email?: string;
  username?: string;
  password: string;
}

/** The server API, available as `auth.api.password`. */
export interface PasswordApi {
  signUp(input: SignUpInput): Promise<SignUpResult>;
  signIn(input: SignInInput): Promise<SignInResult>;
  verifyEmail(input: { token: string }): Promise<{ user: PublicUser }>;
  /** Succeeds even if the address is unknown or already verified. */
  sendVerificationEmail(input: { email: string }): Promise<void>;
  /** Succeeds even if the address is unknown. */
  forgotPassword(input: { email: string }): Promise<void>;
  /** Also verifies the email address, lifts a lockout and ends every session. */
  resetPassword(input: { token: string; newPassword: string }): Promise<void>;
  /** Ends every session except `currentSessionId`. */
  changePassword(input: {
    userId: string;
    currentSessionId?: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<void>;
}

type UserRow = User & Fields;
type PasswordAccount = Account & {
  passwordHash?: string | null;
  lockedUntil?: Date | null;
};

export function createPasswordApi(ctx: AuthContext, options: PasswordOptions): PasswordApi {
  const { adapter, config } = ctx;
  const hasher = options.hasher ?? argon2Hasher();
  const hashers = [hasher, ...(options.legacyHashers ?? [])];
  const policy = options.policy ?? {};
  const emails = { ...defaultEmails, ...options.emails };
  const requireVerified = options.requireEmailVerification ?? true;
  const lockout = options.lockout === false ? null : (options.lockout ?? {});
  const maxAttempts = lockout?.maxAttempts ?? 5;
  const lockSeconds = lockout?.duration ?? 15 * 60;

  if (requireVerified && !config.email) {
    throw new AuthError(
      "CONFIG_ERROR",
      "The password plugin needs `email` in createAuth, or `requireEmailVerification: false`.",
    );
  }

  // The same password can be typed as different Unicode sequences on different devices.
  const normalizePassword = (password: string) => password.normalize("NFKC");
  const hashPassword = (password: string) => hasher.hash(normalizePassword(password));

  let dummyHash: Promise<string> | undefined;
  /** Compared against when there is no real hash, so that both cases take as long. */
  const getDummyHash = () => (dummyHash ??= hasher.hash(randomToken()));

  async function verifyHash(hash: string, password: string): Promise<boolean> {
    const match = hashers.find((h) => h.supports(hash));
    return match ? match.verify(hash, normalizePassword(password)) : false;
  }

  const getPasswordAccount = (userId: string) =>
    adapter.getAccount(PROVIDER_ID, userId) as Promise<PasswordAccount | null>;

  /** Checks a password, counting failures. Every kind of failure looks the same. */
  async function checkPassword(user: UserRow | null, password: string): Promise<boolean> {
    const fallback = await getDummyHash();
    const account = user && (await getPasswordAccount(user.id));
    const hash = account?.passwordHash;
    const now = Date.now();
    const locked = !!lockout && !!account?.lockedUntil && account.lockedUntil.getTime() > now;
    if (!user || !account || !hash || locked) {
      await verifyHash(fallback, password);
      return false;
    }

    let attempts = 0;
    if (lockout) {
      if (account.lockedUntil) {
        await adapter.updateAccount(account.id, { failedAttempts: 0, lockedUntil: null });
      }
      // Counted before checking, so parallel guesses cannot exceed the limit.
      attempts = await adapter.increment("account", account.id, "failedAttempts");
    }
    const overLimit = !!lockout && attempts > maxAttempts;
    const valid = await verifyHash(overLimit ? fallback : hash, password);

    if (valid && !overLimit) {
      const stale = !hasher.supports(hash) || hasher.needsRehash(hash);
      const update: Fields = {
        ...(lockout ? { failedAttempts: 0, lockedUntil: null } : {}),
        ...(stale ? { passwordHash: await hashPassword(password) } : {}),
      };
      if (Object.keys(update).length > 0) await adapter.updateAccount(account.id, update);
      return true;
    }
    if (lockout && attempts >= maxAttempts) {
      const lockedUntil = new Date(now + lockSeconds * 1000);
      await adapter.updateAccount(account.id, { lockedUntil });
      if (attempts === maxAttempts && lockout.onLockout) {
        const event = { user: ctx.publicUser(user), lockedUntil };
        ctx.runInBackground(async () => lockout.onLockout!(event));
      }
    }
    return false;
  }

  /** Sets the password, adding this login method if the user does not have it yet. */
  async function setPassword(userId: string, passwordHash: string): Promise<void> {
    const fields = { passwordHash, failedAttempts: 0, lockedUntil: null };
    const account = await getPasswordAccount(userId);
    if (account) {
      await adapter.updateAccount(account.id, fields);
      return;
    }
    const now = new Date();
    await adapter.linkAccount({
      id: randomToken(16),
      userId,
      providerId: PROVIDER_ID,
      accountId: userId,
      createdAt: now,
      updatedAt: now,
      ...fields,
    });
  }

  const canEmail = (email: string) => ctx.checkRateLimit(`email:${email}`, EMAIL_LIMIT);
  const send = (to: string, content: EmailContent) =>
    ctx.sendEmail({ to, ...content } satisfies EmailMessage);

  function link(configured: string | undefined, page: string, token: string): string {
    const url = new URL(configured ?? `${config.baseURL}/${page}`);
    url.searchParams.set("token", token);
    return url.toString();
  }

  async function sendVerification(user: UserRow): Promise<void> {
    const email = user.email!;
    const token = await ctx.tokens.issue({
      purpose: VERIFY,
      identifier: email,
      userId: user.id,
      ttl: options.verifyEmailTTL ?? 24 * 3600,
    });
    const url = link(options.verifyEmailURL, "verify-email", token);
    await send(email, emails.verifyEmail({ user: ctx.publicUser(user), url, token }));
  }

  /** Handles a sign-up for an address that exists, when that must stay hidden. */
  async function repeatSignUp(user: UserRow, passwordHash: string, profile: Fields) {
    const email = user.email!;
    if (!(await canEmail(email))) return;
    const [accounts, sessions] = await Promise.all([
      adapter.listAccounts(user.id),
      adapter.listSessions(user.id),
    ]);
    const unclaimed =
      !user.emailVerified &&
      sessions.length === 0 &&
      accounts.every((account) => account.providerId === PROVIDER_ID);
    if (!unclaimed) {
      await send(email, emails.alreadyRegistered({ user: ctx.publicUser(user) }));
      return;
    }
    // Nobody has proved they own the address, so the newest sign-up wins. Keeping the first
    // password would let someone register a stranger's address and wait for them to verify it.
    await setPassword(user.id, passwordHash);
    await sendVerification(await adapter.updateUser(user.id, profile));
  }

  const isConflict = (error: unknown) => isAuthError(error) && error.code === "CONFLICT";

  const requireEmailSender = () => {
    if (!config.email) throw new AuthError("EMAIL_NOT_CONFIGURED");
  };

  return {
    async signUp(input) {
      const email = normalizeEmail(input.email);
      const username = input.username?.toLowerCase();
      if (username !== undefined && !options.username) {
        throw new AuthError("BAD_REQUEST", "Usernames are not enabled.");
      }
      await checkPolicy(normalizePassword(input.password), policy);
      // Hashed even when the address exists, so that timing does not give it away.
      const passwordHash = await hashPassword(input.password);
      const profile = { name: input.name ?? null, ...(username ? { username } : {}) };

      let existing = await adapter.getUserByEmail(email);
      const assertUsernameFree = async () => {
        const owner = username ? await adapter.getUserByField("username", username) : null;
        const reclaiming = owner && owner.id === existing?.id && !owner.emailVerified;
        if (owner && !reclaiming) throw new AuthError("USERNAME_TAKEN");
      };
      await assertUsernameFree();

      let user: UserRow | null = null;
      if (!existing) {
        try {
          user = await ctx.createUser(
            { email, ...profile },
            { providerId: PROVIDER_ID, passwordHash, failedAttempts: 0, lockedUntil: null },
          );
        } catch (error) {
          if (!isConflict(error)) throw error;
          // Somebody took the email or the username a moment ago.
          existing = await adapter.getUserByEmail(email);
          await assertUsernameFree();
          if (!existing) throw error;
        }
      }

      if (requireVerified) {
        ctx.runInBackground(async () => {
          if (!user) await repeatSignUp(existing!, passwordHash, profile);
          else if (await canEmail(email)) await sendVerification(user);
        });
        return { status: "verification_required" };
      }
      if (!user) throw new AuthError("EMAIL_TAKEN");
      const created = user;
      if (config.email) {
        ctx.runInBackground(async () => {
          if (await canEmail(email)) await sendVerification(created);
        });
      }
      return ctx.completeSignIn(created, {
        amr: ["pwd"],
        method: PROVIDER_ID,
        request: input.request,
        clientIp: input.clientIp,
      });
    },

    async signIn(input) {
      const user = input.email
        ? await adapter.getUserByEmail(normalizeEmail(input.email))
        : input.username && options.username
          ? await adapter.getUserByField("username", input.username.toLowerCase())
          : null;
      if (!(await checkPassword(user, input.password)) || !user) {
        throw new AuthError("INVALID_CREDENTIALS");
      }
      // Only said to somebody who knows the password.
      if (requireVerified && !user.emailVerified) throw new AuthError("EMAIL_NOT_VERIFIED");
      return ctx.completeSignIn(user, {
        amr: ["pwd"],
        method: PROVIDER_ID,
        request: input.request,
        clientIp: input.clientIp,
      });
    },

    async verifyEmail({ token }) {
      const row = await ctx.tokens.consume(VERIFY, token);
      const user = row?.userId ? await adapter.getUserById(row.userId) : null;
      // The address may have changed since the email was sent.
      if (!user || user.email !== row!.identifier) throw new AuthError("INVALID_TOKEN");
      const verified = await adapter.updateUser(user.id, {
        emailVerified: user.emailVerified ?? new Date(),
      });
      return { user: ctx.publicUser(verified) };
    },

    async sendVerificationEmail(input) {
      requireEmailSender();
      const email = normalizeEmail(input.email);
      ctx.runInBackground(async () => {
        const user = await adapter.getUserByEmail(email);
        if (user && !user.emailVerified && (await canEmail(email))) await sendVerification(user);
      });
    },

    async forgotPassword(input) {
      requireEmailSender();
      const email = normalizeEmail(input.email);
      // In the background, so that the response time does not reveal whether a user exists.
      ctx.runInBackground(async () => {
        const user = await adapter.getUserByEmail(email);
        if (!user || !(await canEmail(email))) return;
        const token = await ctx.tokens.issue({
          purpose: RESET,
          identifier: email,
          userId: user.id,
          ttl: options.resetPasswordTTL ?? 3600,
        });
        const url = link(options.resetPasswordURL, "reset-password", token);
        await send(email, emails.resetPassword({ user: ctx.publicUser(user), url, token }));
      });
    },

    async resetPassword({ token, newPassword }) {
      // Checked first, so that a weak password does not use the token up.
      await checkPolicy(normalizePassword(newPassword), policy);
      const passwordHash = await hashPassword(newPassword);
      const row = await ctx.tokens.consume(RESET, token);
      const user = row?.userId ? await adapter.getUserById(row.userId) : null;
      if (!user || user.email !== row!.identifier) throw new AuthError("INVALID_TOKEN");
      await setPassword(user.id, passwordHash);
      if (!user.emailVerified) await adapter.updateUser(user.id, { emailVerified: new Date() });
      await adapter.deleteUserSessions(user.id);
    },

    async changePassword({ userId, currentSessionId, currentPassword, newPassword }) {
      const user = await adapter.getUserById(userId);
      if (!(await checkPassword(user, currentPassword))) {
        throw new AuthError("INVALID_CREDENTIALS", "The current password is incorrect.");
      }
      await checkPolicy(normalizePassword(newPassword), policy);
      await setPassword(userId, await hashPassword(newPassword));
      // A reset link sent earlier must not outlive the change.
      if (user!.email) await adapter.deleteVerificationTokens(RESET, user!.email);
      await adapter.deleteUserSessions(userId, currentSessionId);
    },
  };
}
