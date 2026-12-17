import type { DatabaseAdapter } from "./adapter.js";
import type { Awaitable, NewUser, PublicSession, PublicUser } from "./models.js";
import type { AnyAuthPlugin } from "./plugin.js";
import type { SessionConfig } from "./session.js";

/** An email to send. */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Connects your email provider. */
export interface EmailSender {
  sendEmail(message: EmailMessage): Promise<void>;
}

/** Counts requests. Use a shared store (such as Redis) when running several instances. */
export interface RateLimitStore {
  hit(key: string, windowSeconds: number): Promise<{ count: number; resetAt: Date }>;
}

/** A limit of `max` requests per `window` seconds. */
export interface RateLimitRule {
  window: number;
  max: number;
}

/**
 * Lifecycle hooks. An error thrown by `beforeUserCreate` stops the sign-up.
 * Errors from the `on*` hooks go to `onError` and never fail the request.
 */
export interface AuthHooks {
  /** Change the new user by returning it, or throw to reject the sign-up. */
  beforeUserCreate?(data: NewUser): Awaitable<NewUser | void>;
  onSignUp?(event: { user: PublicUser; method: string }): Awaitable<void>;
  onSignIn?(event: { user: PublicUser; session: PublicSession; method: string }): Awaitable<void>;
  onSignOut?(event: { userId: string; sessionId: string }): Awaitable<void>;
  onSessionCreate?(event: { user: PublicUser; session: PublicSession }): Awaitable<void>;
}

/** Cookie settings. */
export interface CookieOptions {
  /** Default: "auth". */
  prefix?: string;
  /** Set to share the cookie across subdomains. */
  domain?: string;
  /** Default: true when `baseURL` is https. */
  secure?: boolean;
  /** Default: "lax". */
  sameSite?: "lax" | "strict" | "none";
}

/** Options for `createAuth`. */
export interface AuthConfig<P extends readonly AnyAuthPlugin[] = readonly AnyAuthPlugin[]> {
  /** At least 32 characters. Generate one with `openssl rand -base64 32`. */
  secret: string;
  /** Public URL of your app, for example "https://example.com". */
  baseURL: string;
  /** Default: "/api/auth". */
  basePath?: string;
  /**
   * Where data is stored. Without one, data is kept in memory and lost on restart: allowed
   * during development, and an error when `NODE_ENV` is "production".
   */
  adapter?: DatabaseAdapter;
  /** Default: `{ strategy: "session" }`. */
  session?: SessionConfig;
  plugins?: P;
  hooks?: AuthHooks;
  cookies?: CookieOptions;
  /** Other origins allowed to make cookie-authenticated requests. */
  trustedOrigins?: string[];
  /** Per-IP limits for the HTTP routes, or false to turn all rate limiting off. */
  rateLimit?: false | ({ store?: RateLimitStore } & Partial<RateLimitRule>);
  /**
   * Finds the client's IP. Only read proxy headers your own proxy sets, because clients can
   * forge them. Without an IP, per-IP limits are skipped.
   */
  getClientIp?: (request: Request) => string | null;
  email?: EmailSender;
  /** Keeps background work alive on serverless platforms, for example `ctx.waitUntil`. */
  background?: (task: Promise<unknown>) => void;
  /** Receives unexpected errors. Default: `console.error`. */
  onError?: (error: unknown) => void;
}

/** The config after defaults are applied. */
export interface ResolvedConfig {
  secret: string;
  /** Origin of the configured `baseURL`. */
  origin: string;
  baseURL: string;
  basePath: string;
  adapter: DatabaseAdapter;
  session: SessionConfig;
  hooks: AuthHooks;
  cookies: Required<Omit<CookieOptions, "domain">> & { domain?: string };
  trustedOrigins: ReadonlySet<string>;
  rateLimit: false | ({ store: RateLimitStore } & RateLimitRule);
  getClientIp: (request: Request) => string | null;
  email?: EmailSender;
  background: (task: Promise<unknown>) => void;
  onError: (error: unknown) => void;
}
