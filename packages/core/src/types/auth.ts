import type { AuthSchema } from "../schema.js";
import type { PublicSession } from "./models.js";
import type { AnyAuthPlugin, PluginApis } from "./plugin.js";
import type { AccessTokenClaims, AuthSession } from "./session.js";

/** Functions for use in your server code. */
export interface CoreApi {
  /** The current session, checked against the database, or null. */
  getSession(input: Request | Headers): Promise<AuthSession | null>;
  /** Ends the current session. Send the returned headers to clear the cookie. */
  signOut(input: Request | Headers): Promise<{ headers: Headers }>;
  revokeSession(sessionId: string): Promise<void>;
  /** Signs a user out everywhere. Returns how many sessions ended. */
  revokeAllSessions(userId: string): Promise<number>;
  /** Active sessions, for a "your devices" page. */
  listSessions(userId: string): Promise<PublicSession[]>;
  /**
   * Checks an access token without using the database. A revoked session's token stays valid
   * here until it expires; use `getSession` when that matters.
   */
  verifyAccessToken(token: string): Promise<AccessTokenClaims | null>;
}

/** Facts about the request that only the host framework knows. */
export interface HandlerOptions {
  /** Used when `getClientIp` is not configured. */
  clientIp?: string | null;
}

/** The object returned by `createAuth`. */
export interface Auth<P extends readonly AnyAuthPlugin[] = readonly []> {
  /** Serves every route under `basePath`. */
  handler(request: Request, options?: HandlerOptions): Promise<Response>;
  api: CoreApi & PluginApis<P>;
  /** Every table and column needed, including those of plugins. Used by the schema generator. */
  schema: AuthSchema;
}
