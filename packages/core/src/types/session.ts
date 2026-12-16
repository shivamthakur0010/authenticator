import type { PublicSession, PublicUser } from "./models.js";

/** Options for server-side sessions held in a cookie. */
export interface CookieSessionOptions {
  /** Lifetime in seconds. Default: 7 days. */
  expiresIn?: number;
  /** How often, in seconds, `GET /session` extends the session. Default: 1 day. */
  updateAge?: number;
}

/** A PEM key pair for RS256. */
export interface JwtKeyPair {
  kid: string;
  /** PKCS#8 PEM. */
  privateKey: string;
  /** SPKI PEM. */
  publicKey: string;
}

/** Options for access and refresh tokens. */
export interface JwtSessionOptions {
  /** Default: HS256, signed with a key derived from `secret`. */
  algorithm?: "HS256" | "RS256";
  /** Required for RS256. The first key signs; all keys verify, which allows rotation. */
  keys?: JwtKeyPair[];
  /** Seconds. Default: 15 minutes. */
  accessTokenTTL?: number;
  /** Seconds, restarted on each refresh. Default: 30 days. */
  refreshTokenTTL?: number;
  /** Default: the origin of `baseURL`. */
  issuer?: string;
  /** Default: the origin of `baseURL`. */
  audience?: string;
}

/** How signed-in state is kept. */
export type SessionConfig =
  | ({ strategy: "session" } & CookieSessionOptions)
  | ({ strategy: "jwt" } & JwtSessionOptions)
  | { strategy: "hybrid"; cookie?: CookieSessionOptions; jwt?: JwtSessionOptions };

/** The signed-in user and their session. */
export interface AuthSession {
  user: PublicUser;
  session: PublicSession;
}

/** Tokens given to API clients. */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  /** Seconds until the access token expires. */
  expiresIn: number;
}

/** Claims inside an access token. */
export interface AccessTokenClaims {
  /** User id. */
  sub: string;
  /** Session id. */
  sid: string;
  amr: string[];
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

/** A further step the user must complete, such as MFA. */
export interface Challenge {
  type: string;
  token: string;
  expiresAt: Date;
}

/** The outcome of a sign-in. Send `headers` to the browser: they carry the cookie. */
export type SignInResult =
  | {
      status: "complete";
      user: PublicUser;
      session: PublicSession;
      tokens?: TokenPair;
      headers: Headers;
    }
  | { status: "challenge"; challenge: Challenge };
