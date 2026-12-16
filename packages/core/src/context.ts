import { AuthError } from "./errors.js";
import { json } from "./http/handler.js";
import { hmac, randomToken } from "./security/crypto.js";
import { toPublicSession } from "./session/manager.js";
import type { SessionManager } from "./session/manager.js";
import type { AuthHooks, ResolvedConfig } from "./types/config.js";
import type { Fields, NewUser, PublicUser, User } from "./types/models.js";
import type { AnyAuthPlugin, AuthContext } from "./types/plugin.js";

const USER_FIELDS = ["id", "email", "emailVerified", "name", "image", "createdAt", "updatedAt"];

/** Lower-cases and trims an email address, so lookups are consistent. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

type EventHook = "onSignUp" | "onSignIn" | "onSignOut" | "onSessionCreate";

export interface InternalContext extends AuthContext {
  /** Runs an `on*` hook on every plugin, then the app. Errors are reported, not thrown. */
  emit<K extends EventHook>(
    name: K,
    event: Parameters<NonNullable<AuthHooks[K]>>[0],
  ): Promise<void>;
}

export function createContext(
  config: ResolvedConfig,
  plugins: readonly AnyAuthPlugin[],
  sessions: SessionManager,
): InternalContext {
  const { adapter } = config;
  const hookSources: AuthHooks[] = [...plugins.map((p) => p.hooks ?? {}), config.hooks];

  // An allow-list: an app's own columns must not leak just because the adapter returns them.
  const publicFields = new Set(USER_FIELDS);
  const declared = new Set(USER_FIELDS);
  for (const plugin of plugins) {
    for (const [name, def] of Object.entries(plugin.schema?.extend?.user ?? {})) {
      if (declared.has(name)) {
        throw new AuthError("CONFIG_ERROR", `Plugin "${plugin.id}" redefines user.${name}.`);
      }
      declared.add(name);
      if (!def.private) publicFields.add(name);
    }
  }

  const ctx: InternalContext = {
    config,
    adapter,

    async emit(name, event) {
      for (const source of hookSources) {
        try {
          await (source[name] as ((e: typeof event) => unknown) | undefined)?.call(source, event);
        } catch (error) {
          config.onError(error);
        }
      }
    },

    publicUser(user) {
      return Object.fromEntries(
        Object.entries(user).filter(([key]) => publicFields.has(key)),
      ) as PublicUser;
    },

    async createUser(input, account) {
      const now = new Date();
      let data: NewUser = {
        emailVerified: null,
        name: null,
        image: null,
        ...input,
        email: input.email ? normalizeEmail(input.email) : null,
        id: randomToken(16),
        createdAt: now,
        updatedAt: now,
      };
      for (const source of hookSources) {
        data = (await source.beforeUserCreate?.(data)) ?? data;
      }
      const user = await adapter.transaction(async (tx) => {
        const created = await tx.createUser(data);
        await tx.linkAccount({
          ...account,
          id: randomToken(16),
          userId: created.id,
          accountId: account.accountId ?? created.id,
          createdAt: now,
          updatedAt: now,
        });
        return created;
      });
      await ctx.emit("onSignUp", { user: ctx.publicUser(user), method: account.providerId });
      return user;
    },

    async completeSignIn(user: User & Fields, options) {
      const publicUser = ctx.publicUser(user);
      for (const plugin of plugins) {
        const challenge = await plugin.hooks?.beforeSessionCreate?.({
          user: publicUser,
          amr: options.amr,
        });
        if (challenge) return { status: "challenge", challenge };
      }
      const created = await sessions.create(user.id, {
        amr: options.amr,
        headers: options.request?.headers,
        clientIp: options.clientIp,
      });
      const session = toPublicSession(created.session);
      await ctx.emit("onSessionCreate", { user: publicUser, session });
      await ctx.emit("onSignIn", { user: publicUser, session, method: options.method });
      return {
        status: "complete",
        user: publicUser,
        session,
        headers: created.headers,
        ...(created.tokens ? { tokens: created.tokens } : {}),
      };
    },

    signInResponse(result) {
      if (result.status === "challenge") return json(result);
      const { headers, ...body } = result;
      return json(body, { headers });
    },

    tokens: {
      async issue({ purpose, identifier, userId, ttl }) {
        const token = randomToken();
        await adapter.deleteVerificationTokens(purpose, identifier);
        await adapter.createVerificationToken({
          id: randomToken(16),
          purpose,
          identifier,
          userId: userId ?? null,
          tokenHash: await hmac(config.secret, "verification-token", token),
          attempts: 0,
          expiresAt: new Date(Date.now() + ttl * 1000),
        });
        return token;
      },
      async consume(purpose, token) {
        const row = await adapter.useVerificationToken(
          purpose,
          await hmac(config.secret, "verification-token", token),
        );
        return row && row.expiresAt.getTime() > Date.now() ? row : null;
      },
    },

    async sendEmail(message) {
      if (!config.email) throw new AuthError("EMAIL_NOT_CONFIGURED");
      await config.email.sendEmail(message);
    },

    async checkRateLimit(key, rule) {
      if (!config.rateLimit) return true;
      const { count } = await config.rateLimit.store.hit(key, rule.window);
      return count <= rule.max;
    },

    runInBackground(task) {
      config.background(task().catch(config.onError));
    },
  };
  return ctx;
}
