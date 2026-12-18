import { resolveConfig } from "./config.js";
import { createContext } from "./context.js";
import { AuthError } from "./errors.js";
import { createHandler } from "./http/handler.js";
import { coreRoutes } from "./http/routes.js";
import { resolveSchema } from "./schema.js";
import { createSessionManager, toPublicSession } from "./session/manager.js";
import type { Auth, CoreApi } from "./types/auth.js";
import type { AuthConfig } from "./types/config.js";
import type { AnyAuthPlugin } from "./types/plugin.js";

const toHeaders = (input: Request | Headers): Headers =>
  "headers" in input ? input.headers : input;

/**
 * Sets up authentication.
 *
 * @example
 * ```ts
 * const auth = createAuth({
 *   secret: process.env.AUTH_SECRET!,
 *   baseURL: "https://example.com",
 *   adapter: prismaAdapter(prisma),
 *   plugins: [password()],
 *   email: { sendEmail },
 * });
 * ```
 */
export function createAuth<const P extends readonly AnyAuthPlugin[] = readonly []>(
  options: AuthConfig<P>,
): Auth<P> {
  const config = resolveConfig(options);
  const plugins: readonly AnyAuthPlugin[] = options.plugins ?? [];
  const schema = resolveSchema(plugins);
  config.adapter.useSchema?.(schema);
  const sessions = createSessionManager(config);
  const ctx = createContext(config, plugins, sessions);

  async function signOut(headers: Headers, refreshToken?: string) {
    const session = await sessions.end(headers, refreshToken);
    if (session) await ctx.emit("onSignOut", { userId: session.userId, sessionId: session.id });
    return { headers: sessions.clearedHeaders() };
  }

  const api: CoreApi = {
    async getSession(input) {
      const active = await sessions.resolve(toHeaders(input));
      return (
        active && {
          user: ctx.publicUser(active.user),
          session: toPublicSession(active.session),
        }
      );
    },
    signOut: (input) => signOut(toHeaders(input)),
    revokeSession: (sessionId) => config.adapter.deleteSession(sessionId),
    revokeAllSessions: (userId) => config.adapter.deleteUserSessions(userId),
    async listSessions(userId) {
      const now = Date.now();
      return (await config.adapter.listSessions(userId))
        .filter((session) => session.expiresAt.getTime() > now)
        .map(toPublicSession);
    },
    verifyAccessToken: (token) => sessions.verifyAccessToken(token),
  };

  const apis: Record<string, object> = { ...api };
  for (const plugin of plugins) {
    if (plugin.id in apis) {
      throw new AuthError("CONFIG_ERROR", `The plugin id "${plugin.id}" is already in use.`);
    }
    apis[plugin.id] = plugin.init?.(ctx) ?? {};
  }

  return {
    handler: createHandler(ctx, sessions, [
      ...coreRoutes(config, sessions, signOut),
      ...plugins.flatMap((plugin) => plugin.routes ?? []),
    ]),
    api: apis as unknown as Auth<P>["api"],
    schema,
  };
}
