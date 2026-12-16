import { definePlugin } from "@yourscope/auth-core";
import type { AuthContext, AuthPlugin } from "@yourscope/auth-core";
import { createPasswordApi } from "./api.js";
import type { PasswordApi } from "./api.js";
import type { PasswordOptions } from "./options.js";
import { passwordRoutes } from "./routes.js";

/**
 * Adds sign-up and sign-in with an email address (or username) and password.
 *
 * @example
 * ```ts
 * createAuth({ ..., plugins: [password({ username: true, policy: { minLength: 10 } })] });
 * ```
 */
export function password(options: PasswordOptions = {}): AuthPlugin<"password", PasswordApi> {
  // Keyed by context, so one plugin instance can serve several `createAuth` calls.
  const apis = new WeakMap<AuthContext, PasswordApi>();
  const getApi = (ctx: AuthContext) => {
    let api = apis.get(ctx);
    if (!api) apis.set(ctx, (api = createPasswordApi(ctx, options)));
    return api;
  };

  return definePlugin({
    id: "password",
    schema: {
      extend: {
        ...(options.username ? { user: { username: { type: "string", unique: true } } } : {}),
        account: {
          passwordHash: { type: "string", private: true },
          failedAttempts: { type: "number", private: true },
          lockedUntil: { type: "date", private: true },
        },
      },
    },
    routes: passwordRoutes(getApi),
    init: getApi,
  });
}

export type * from "./api.js";
export type { EmailContent, PasswordEmails } from "./emails.js";
export { argon2Hasher, bcryptHasher } from "./hashers.js";
export type { Argon2Options, PasswordHasher } from "./hashers.js";
export type { PasswordOptions } from "./options.js";
export type { PasswordPolicy } from "./policy.js";
