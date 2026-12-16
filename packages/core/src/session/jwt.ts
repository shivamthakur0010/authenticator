import { errors, exportJWK, importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";
import type { JWK, JWTVerifyGetKey } from "jose";
import { AuthError } from "../errors.js";
import { hmacBytes } from "../security/crypto.js";
import type { ResolvedConfig } from "../types/config.js";
import type { Session } from "../types/models.js";
import type { AccessTokenClaims, JwtSessionOptions } from "../types/session.js";

export interface AccessTokens {
  ttl: number;
  sign(session: Session): Promise<string>;
  verify(token: string): Promise<AccessTokenClaims | null>;
  /** Public keys in JWKS format. Empty for HS256, whose key is secret. */
  jwks(): Promise<{ keys: JWK[] }>;
}

interface Keys {
  sign: { key: CryptoKey | Uint8Array; kid?: string };
  resolve: JWTVerifyGetKey;
  jwks: JWK[];
}

async function loadKeys(config: ResolvedConfig, options: JwtSessionOptions): Promise<Keys> {
  if (options.algorithm !== "RS256") {
    const key = await hmacBytes(config.secret, "jwt");
    return { sign: { key }, resolve: () => key, jwks: [] };
  }
  const pairs = options.keys!;
  const publicKeys = new Map<string, CryptoKey>();
  const jwks: JWK[] = [];
  for (const pair of pairs) {
    const key = await importSPKI(pair.publicKey, "RS256", { extractable: true });
    publicKeys.set(pair.kid, key);
    jwks.push({ ...(await exportJWK(key)), kid: pair.kid, alg: "RS256", use: "sig" });
  }
  return {
    sign: { key: await importPKCS8(pairs[0]!.privateKey, "RS256"), kid: pairs[0]!.kid },
    resolve: ({ kid }) => {
      const key = publicKeys.get(kid ?? "");
      if (!key) throw new errors.JWKSNoMatchingKey();
      return key;
    },
    jwks,
  };
}

/** Signs and verifies access tokens. */
export function createAccessTokens(
  config: ResolvedConfig,
  options: JwtSessionOptions,
): AccessTokens {
  const alg = options.algorithm ?? "HS256";
  const ttl = options.accessTokenTTL ?? 15 * 60;
  const issuer = options.issuer ?? config.origin;
  const audience = options.audience ?? config.origin;
  if (alg === "RS256") {
    if (!options.keys?.length) throw new AuthError("CONFIG_ERROR", "RS256 needs `keys`.");
    if (new Set(options.keys.map((k) => k.kid)).size !== options.keys.length) {
      throw new AuthError("CONFIG_ERROR", "Each RS256 key needs its own `kid`.");
    }
  }

  let keys: Promise<Keys> | undefined;
  const getKeys = () => (keys ??= loadKeys(config, options));

  return {
    ttl,
    async sign(session) {
      const { sign } = await getKeys();
      return new SignJWT({ sid: session.id, amr: session.amr })
        .setProtectedHeader({ alg, typ: "at+jwt", ...(sign.kid ? { kid: sign.kid } : {}) })
        .setSubject(session.userId)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt()
        .setExpirationTime(`${ttl}s`)
        .sign(sign.key);
    },
    async verify(token) {
      // Loaded outside the try block so that a bad key is reported, not read as a bad token.
      const { resolve } = await getKeys();
      try {
        const { payload } = await jwtVerify(token, resolve, {
          algorithms: [alg],
          typ: "at+jwt",
          issuer,
          audience,
          requiredClaims: ["sub", "sid", "exp"],
        });
        return payload as unknown as AccessTokenClaims;
      } catch (error) {
        if (error instanceof errors.JOSEError) return null;
        throw error;
      }
    },
    async jwks() {
      return { keys: (await getKeys()).jwks };
    },
  };
}
