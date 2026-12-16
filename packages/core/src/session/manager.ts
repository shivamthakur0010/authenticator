import { AuthError } from "../errors.js";
import { readCookie, serializeSessionCookie, sessionCookieName } from "../http/cookies.js";
import { constantTimeEqual, hmac, randomToken } from "../security/crypto.js";
import type { ResolvedConfig } from "../types/config.js";
import type { Fields, PublicSession, Session, User } from "../types/models.js";
import type {
  AccessTokenClaims,
  CookieSessionOptions,
  JwtSessionOptions,
  TokenPair,
} from "../types/session.js";
import { createAccessTokens } from "./jwt.js";
import { bearerToken, wantsTokens } from "./transport.js";

/** Replaying a refresh token this soon is treated as two tabs racing, not as theft. */
const REFRESH_GRACE_MS = 10_000;

export interface ActiveSession {
  user: User & Fields;
  session: Session;
}

export function toPublicSession(session: Session): PublicSession {
  return {
    id: session.id,
    userId: session.userId,
    kind: session.kind,
    amr: session.amr,
    expiresAt: session.expiresAt,
    createdAt: session.createdAt,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
  };
}

export function createSessionManager(config: ResolvedConfig) {
  const { adapter, session: strategy } = config;
  const cookieOptions: CookieSessionOptions | null =
    strategy.strategy === "session"
      ? strategy
      : strategy.strategy === "hybrid"
        ? (strategy.cookie ?? {})
        : null;
  const jwtOptions: JwtSessionOptions | null =
    strategy.strategy === "jwt"
      ? strategy
      : strategy.strategy === "hybrid"
        ? (strategy.jwt ?? {})
        : null;

  const cookieTTL = cookieOptions?.expiresIn ?? 7 * 24 * 3600;
  const updateAge = cookieOptions?.updateAge ?? 24 * 3600;
  const refreshTTL = jwtOptions?.refreshTokenTTL ?? 30 * 24 * 3600;
  const accessTokens = jwtOptions ? createAccessTokens(config, jwtOptions) : null;

  const hashToken = (token: string) => hmac(config.secret, "session-token", token);
  const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000);

  /** `<session id>.<random>.<signature>`: the signature proves that we issued it. */
  async function newRefreshToken(sessionId: string): Promise<string> {
    const body = `${sessionId}.${randomToken()}`;
    return `${body}.${await hmac(config.secret, "refresh-token", body)}`;
  }

  /** The session id in a refresh token we signed, or null. */
  async function refreshTokenSessionId(token: string): Promise<string | null> {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const expected = await hmac(config.secret, "refresh-token", `${parts[0]}.${parts[1]}`);
    return constantTimeEqual(parts[2]!, expected) ? parts[0]! : null;
  }

  async function tokenPair(session: Session, refreshToken: string): Promise<TokenPair> {
    return {
      accessToken: await accessTokens!.sign(session),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: accessTokens!.ttl,
    };
  }

  /** Adds the user, removing the session if it has expired. */
  async function activate(session: Session | null): Promise<ActiveSession | null> {
    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await adapter.deleteSession(session.id);
      return null;
    }
    const user = await adapter.getUserById(session.userId);
    return user && { user, session };
  }

  async function resolve(headers: Headers): Promise<ActiveSession | null> {
    if (accessTokens) {
      const token = bearerToken(headers);
      // A bad bearer token never falls back to the cookie: the CSRF check relies on this.
      if (token) {
        const claims = await accessTokens.verify(token);
        const session = claims && (await adapter.getSession(claims.sid));
        return session?.kind === "refresh" && session.userId === claims!.sub
          ? activate(session)
          : null;
      }
    }
    if (!cookieOptions) return null;
    const token = readCookie(headers, sessionCookieName(config));
    if (!token) return null;
    const session = await adapter.getSessionByTokenHash(await hashToken(token));
    return session?.kind === "cookie" ? activate(session) : null;
  }

  return {
    accessTokens,
    resolve,

    async create(
      userId: string,
      options: { amr: string[]; headers?: Headers; clientIp?: string | null },
    ): Promise<{ session: Session; tokens?: TokenPair; headers: Headers }> {
      const useTokens = wantsTokens(config, options.headers);
      const id = randomToken(16);
      const token = useTokens ? await newRefreshToken(id) : randomToken();
      const session = await adapter.createSession({
        id,
        userId,
        kind: useTokens ? "refresh" : "cookie",
        tokenHash: await hashToken(token),
        previousTokenHash: null,
        rotatedAt: null,
        amr: options.amr,
        expiresAt: inSeconds(useTokens ? refreshTTL : cookieTTL),
        createdAt: new Date(),
        ipAddress: options.clientIp ?? null,
        userAgent: options.headers?.get("user-agent")?.slice(0, 512) ?? null,
      });
      const headers = new Headers();
      if (useTokens) return { session, headers, tokens: await tokenPair(session, token) };
      headers.append("set-cookie", serializeSessionCookie(config, token, cookieTTL));
      return { session, headers };
    },

    /** Extends a cookie session once `updateAge` has passed. Null when it isn't due. */
    async renew(
      headers: Headers,
      session: Session,
    ): Promise<{ session: Session; headers: Headers } | null> {
      if (session.kind !== "cookie") return null;
      const lastRenewed = session.expiresAt.getTime() - cookieTTL * 1000;
      if (Date.now() < lastRenewed + updateAge * 1000) return null;
      const token = readCookie(headers, sessionCookieName(config))!;
      const renewed = await adapter.updateSession(session.id, { expiresAt: inSeconds(cookieTTL) });
      return {
        session: renewed,
        headers: new Headers({ "set-cookie": serializeSessionCookie(config, token, cookieTTL) }),
      };
    },

    /** Swaps a refresh token for a new pair. Reusing an old one ends the session. */
    async refresh(token: string): Promise<TokenPair> {
      const sessionId = await refreshTokenSessionId(token);
      const active = sessionId && (await activate(await adapter.getSession(sessionId)));
      if (!active || active.session.kind !== "refresh") {
        throw new AuthError("INVALID_REFRESH_TOKEN");
      }
      const { session } = active;
      const hash = await hashToken(token);

      if (!constantTimeEqual(hash, session.tokenHash)) {
        const isRace =
          session.previousTokenHash !== null &&
          session.rotatedAt !== null &&
          constantTimeEqual(hash, session.previousTokenHash) &&
          Date.now() - session.rotatedAt.getTime() < REFRESH_GRACE_MS;
        if (isRace) throw new AuthError("REFRESH_CONFLICT");
        await adapter.deleteSession(session.id);
        throw new AuthError("REFRESH_TOKEN_REUSED");
      }

      const next = await newRefreshToken(session.id);
      const rotated = await adapter.rotateSession(session.id, hash, {
        tokenHash: await hashToken(next),
        previousTokenHash: hash,
        rotatedAt: new Date(),
        expiresAt: inSeconds(refreshTTL),
      });
      // Another request rotated it between our read and our write.
      if (!rotated) throw new AuthError("REFRESH_CONFLICT");
      return tokenPair(rotated, next);
    },

    /** Ends the session that the request, or the given refresh token, belongs to. */
    async end(headers: Headers, refreshToken?: string): Promise<Session | null> {
      let session = (await resolve(headers))?.session ?? null;
      if (!session && refreshToken && jwtOptions) {
        const id = await refreshTokenSessionId(refreshToken);
        session = id ? await adapter.getSession(id) : null;
      }
      if (session) await adapter.deleteSession(session.id);
      return session;
    },

    /** Headers that clear the session cookie, if this strategy uses one. */
    clearedHeaders(): Headers {
      const headers = new Headers();
      if (cookieOptions) headers.append("set-cookie", serializeSessionCookie(config, "", 0));
      return headers;
    },

    async verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
      return accessTokens ? accessTokens.verify(token) : null;
    },
  };
}

export type SessionManager = ReturnType<typeof createSessionManager>;
