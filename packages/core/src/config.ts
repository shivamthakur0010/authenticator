import { z } from "zod";
import { AuthError } from "./errors.js";
import { memoryAdapter } from "./adapters/memory.js";
import { memoryRateLimitStore } from "./security/rate-limit.js";
import type { AuthConfig, ResolvedConfig } from "./types/config.js";

const seconds = z.number().int().positive().optional();
const cookieSession = { expiresIn: seconds, updateAge: z.number().int().min(0).optional() };
const jwtSession = {
  algorithm: z.enum(["HS256", "RS256"]).optional(),
  accessTokenTTL: seconds,
  refreshTokenTTL: seconds,
};

const schema = z.object({
  secret: z.string().min(32, "must be at least 32 characters"),
  baseURL: z.url({ protocol: /^https?$/, error: "must be an http(s) URL" }),
  basePath: z
    .string()
    .regex(/^(\/[\w.-]+)+$/, 'must look like "/api/auth"')
    .optional(),
  adapter: z.custom((value) => typeof value === "object" && value !== null).optional(),
  session: z
    .discriminatedUnion("strategy", [
      z.object({ strategy: z.literal("session"), ...cookieSession }),
      z.object({ strategy: z.literal("jwt"), ...jwtSession }),
      z.object({
        strategy: z.literal("hybrid"),
        cookie: z.object(cookieSession).optional(),
        jwt: z.object(jwtSession).optional(),
      }),
    ])
    .optional(),
  cookies: z
    .object({
      prefix: z
        .string()
        .regex(/^[\w-]+$/, "may only contain letters, digits, _ and -")
        .optional(),
      domain: z
        .string()
        .regex(/^[\w.-]+$/, "must be a domain name")
        .optional(),
    })
    .optional(),
  trustedOrigins: z.array(z.url()).optional(),
});

const NO_ADAPTER =
  "Pass an `adapter` to createAuth, for example from @authkit-js/adapter-prisma, " +
  "adapter-drizzle, adapter-sql, adapter-kysely, adapter-mongodb, adapter-mongoose, " +
  "adapter-typeorm or adapter-sequelize.";

/** Read without touching `process` directly, which edge runtimes lack. */
function isProduction(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  return env?.NODE_ENV === "production";
}

/** Checks the config and applies defaults. */
export function resolveConfig(config: AuthConfig): ResolvedConfig {
  const parsed = schema.safeParse(config);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new AuthError("CONFIG_ERROR", `Invalid auth config. ${problems.join("; ")}`);
  }

  const { origin, protocol } = new URL(config.baseURL);
  const secure = config.cookies?.secure ?? protocol === "https:";
  const sameSite = config.cookies?.sameSite ?? "lax";
  if (sameSite === "none" && !secure) {
    throw new AuthError("CONFIG_ERROR", 'Cookies with sameSite "none" must be secure.');
  }

  const onError = config.onError ?? ((error: unknown) => console.error("[auth]", error));
  let adapter = config.adapter;
  if (!adapter) {
    if (isProduction()) throw new AuthError("CONFIG_ERROR", NO_ADAPTER);
    onError(new Error(`Using an in-memory database: all data is lost on restart. ${NO_ADAPTER}`));
    adapter = memoryAdapter();
  }
  return {
    secret: config.secret,
    origin,
    baseURL: config.baseURL.replace(/\/+$/, ""),
    basePath: config.basePath ?? "/api/auth",
    adapter,
    session: config.session ?? { strategy: "session" },
    hooks: config.hooks ?? {},
    cookies: {
      prefix: config.cookies?.prefix ?? "auth",
      secure,
      sameSite,
      ...(config.cookies?.domain ? { domain: config.cookies.domain } : {}),
    },
    trustedOrigins: new Set([
      origin,
      ...(config.trustedOrigins ?? []).map((url) => new URL(url).origin),
    ]),
    rateLimit:
      config.rateLimit === false
        ? false
        : {
            store: config.rateLimit?.store ?? memoryRateLimitStore(),
            window: config.rateLimit?.window ?? 60,
            max: config.rateLimit?.max ?? 100,
          },
    getClientIp: config.getClientIp ?? (() => null),
    ...(config.email ? { email: config.email } : {}),
    background: config.background ?? (() => {}),
    onError,
  };
}
