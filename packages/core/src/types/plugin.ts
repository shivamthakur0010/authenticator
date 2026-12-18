import type { ZodType } from "zod";
import type { DatabaseAdapter } from "./adapter.js";
import type { AuthHooks, EmailMessage, RateLimitRule, ResolvedConfig } from "./config.js";
import type {
  Awaitable,
  Fields,
  NewAccount,
  PublicUser,
  User,
  VerificationToken,
} from "./models.js";
import type { AuthSession, Challenge, SignInResult } from "./session.js";

/** Describes a database column. */
export interface FieldDef {
  type: "string" | "number" | "boolean" | "date" | "json";
  required?: boolean;
  unique?: boolean;
  /** Never included in a response. */
  private?: boolean;
  /** Add a database index. */
  index?: boolean;
  /** A foreign key. */
  references?: { model: string; field: string; onDelete?: "cascade" | "set null" };
}

/** Database columns and tables a plugin needs. */
export interface PluginSchema {
  extend?: Partial<Record<"user" | "account" | "session", Record<string, FieldDef>>>;
  models?: Record<string, Record<string, FieldDef>>;
}

/** Passed to a route handler. */
export interface RouteContext<Body = unknown, S = AuthSession | null> {
  request: Request;
  /** The validated body, or undefined when the route declares no schema. */
  body: Body;
  /** The session on routes with `auth: true`; otherwise null. */
  session: S;
  clientIp: string | null;
  ctx: AuthContext;
}

/** An HTTP route. Prefer `defineRoute`, which types the handler. */
export interface RouteDef {
  method: "GET" | "POST";
  /** Relative to `basePath`, for example "/sign-in/email". */
  path: string;
  body?: ZodType;
  /** Reject the request when nobody is signed in. */
  auth?: boolean;
  rateLimit?: RateLimitRule;
  handler(route: RouteContext): Promise<Response>;
}

/** Hooks available to plugins. */
export interface PluginHooks extends AuthHooks {
  /** Return a challenge (such as MFA) to pause the sign-in before a session exists. */
  beforeSessionCreate?(event: { user: PublicUser; amr: string[] }): Awaitable<Challenge | void>;
}

/** Details of a new user, before defaults are applied. */
export type CreateUserInput = Partial<Omit<User, "id" | "createdAt" | "updatedAt">> & Fields;

/** The login method created with a user. `accountId` defaults to the user's id. */
export type CreateAccountInput = Pick<NewAccount, "providerId"> & {
  accountId?: string;
} & Fields;

/** Options for `AuthContext.completeSignIn`. */
export interface CompleteSignInOptions {
  amr: string[];
  /** Reported to `onSignIn`, for example "password". */
  method: string;
  request?: Request;
  clientIp?: string | null;
}

/** What plugins use to work with the core. */
export interface AuthContext {
  config: ResolvedConfig;
  adapter: DatabaseAdapter;
  /** Creates a user and their first account together, running the hooks. */
  createUser(user: CreateUserInput, account: CreateAccountInput): Promise<User & Fields>;
  /** The only way a plugin can start a session. */
  completeSignIn(user: User & Fields, options: CompleteSignInOptions): Promise<SignInResult>;
  /** Turns a sign-in result into a response, including cookies. */
  signInResponse(result: SignInResult): Response;
  /** Removes private and unknown columns. */
  publicUser(user: User & Fields): PublicUser;
  tokens: {
    /** Creates a single-use token, replacing earlier ones for the same purpose and identifier. */
    issue(options: {
      purpose: string;
      identifier: string;
      userId?: string;
      /** Seconds. */
      ttl: number;
    }): Promise<string>;
    /** Uses a token up. Null when it is unknown, used or expired. */
    consume(purpose: string, token: string): Promise<VerificationToken | null>;
  };
  sendEmail(message: EmailMessage): Promise<void>;
  /** Counts a hit. False when over the limit. Always true when rate limiting is off. */
  checkRateLimit(key: string, rule: RateLimitRule): Promise<boolean>;
  /** Runs work after the response, reporting errors to `onError`. */
  runInBackground(task: () => Promise<unknown>): void;
}

/** A login method or feature. Build one with `definePlugin`. */
export interface AuthPlugin<Id extends string = string, Api extends object = object> {
  /** Also the name of its server API: `auth.api[id]`. */
  id: Id;
  schema?: PluginSchema;
  routes?: RouteDef[];
  hooks?: PluginHooks;
  /** Called once by `createAuth`. Returns the plugin's server API. */
  init?(ctx: AuthContext): Api;
}

export type AnyAuthPlugin = AuthPlugin<string, object>;

/** Maps a list of plugins to their server APIs, keyed by id. */
export type PluginApis<P extends readonly AnyAuthPlugin[]> = {
  [K in P[number] as K["id"]]: K extends AuthPlugin<string, infer Api> ? Api : never;
};
