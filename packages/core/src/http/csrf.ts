import { AuthError } from "../errors.js";
import type { ResolvedConfig } from "../types/config.js";
import { bearerToken, wantsTokens } from "../session/transport.js";
import { readCookie, sessionCookieName } from "./cookies.js";

/**
 * Rejects cross-site requests that could use, or set, a session cookie.
 *
 * Browsers attach `Origin` to every cross-site POST, so it must be trusted when present. It
 * may only be missing when there is no session cookie to abuse.
 */
export function assertTrustedOrigin(config: ResolvedConfig, request: Request): void {
  if (request.method === "GET" || config.session.strategy === "jwt") return;

  const hasCookie = readCookie(request.headers, sessionCookieName(config)) !== null;
  if (config.session.strategy === "hybrid") {
    // With a bearer token, the cookie is ignored. Token mode never sets one.
    if (bearerToken(request.headers)) return;
    if (wantsTokens(config, request.headers) && !hasCookie) return;
  }

  const origin = request.headers.get("origin");
  if (origin !== null) {
    if (!config.trustedOrigins.has(origin)) throw new AuthError("CSRF_REJECTED");
  } else if (hasCookie || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new AuthError("CSRF_REJECTED");
  }
}
