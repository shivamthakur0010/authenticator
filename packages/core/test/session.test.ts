import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bearer, code, ORIGIN, setup } from "./helpers.js";

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());
const advance = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
const DAY = 86_400;

describe("cookie sessions", () => {
  it("signs in, reads the session and signs out", async () => {
    const t = await setup();
    const response = await t.call("POST", "/trust");
    const setCookie = response.headers.get("set-cookie")!;
    expect(setCookie).toMatch(
      /^auth\.session=[\w-]{43}; Path=\/; Max-Age=604800; HttpOnly; SameSite=Lax$/,
    );
    expect(await response.json()).not.toHaveProperty("tokens");

    const cookie = setCookie.split(";")[0]!;
    const body = await (await t.call("GET", "/session", { headers: { cookie } })).json();
    expect(body.user.email).toBe("a@example.com");
    expect(body.session).not.toHaveProperty("tokenHash");
    expect(await t.api.getSession(new Headers({ cookie }))).toMatchObject({
      user: { id: t.user.id },
    });

    const out = await t.call("POST", "/sign-out", { headers: { cookie } });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await t.api.getSession(new Headers({ cookie }))).toBeNull();
  });

  it("stores only a hash of the cookie", async () => {
    const t = await setup();
    const cookie = await t.cookie();
    const [session] = await t.adapter.listSessions(t.user.id);
    expect(cookie).not.toContain(session!.tokenHash);
  });

  it("uses a __Host- cookie on https, and __Secure- with a domain", async () => {
    const secure = await setup(undefined, { baseURL: "https://example.com" });
    const headers = { origin: "https://example.com" };
    const first = (await secure.call("POST", "/trust", { headers })).headers.get("set-cookie");
    expect(first).toMatch(/^__Host-auth\.session=.*; Secure$/);
    const shared = await setup(undefined, {
      baseURL: "https://example.com",
      cookies: { domain: "example.com" },
    });
    const second = (await shared.call("POST", "/trust", { headers })).headers.get("set-cookie");
    expect(second).toMatch(/^__Secure-auth\.session=.*Domain=example\.com$/);
  });

  it("expires, and is deleted", async () => {
    const t = await setup({ strategy: "session", expiresIn: 60 });
    const cookie = await t.cookie();
    advance(61);
    expect(await t.api.getSession(new Headers({ cookie }))).toBeNull();
    expect(await t.adapter.listSessions(t.user.id)).toEqual([]);
  });

  it("is extended by GET /session once updateAge has passed", async () => {
    const t = await setup();
    const cookie = await t.cookie();
    const get = () => t.call("GET", "/session", { headers: { cookie } });
    expect((await get()).headers.get("set-cookie")).toBeNull();
    advance(2 * DAY);
    expect((await get()).headers.get("set-cookie")).toContain(cookie);
    expect((await get()).headers.get("set-cookie")).toBeNull();
    advance(6 * DAY);
    expect(await t.api.getSession(new Headers({ cookie }))).not.toBeNull();
  });

  it("lists and revokes sessions", async () => {
    const t = await setup();
    const cookie = await t.cookie();
    await t.cookie();
    const current = (await t.api.getSession(new Headers({ cookie })))!.session;
    expect(await t.api.listSessions(t.user.id)).toHaveLength(2);
    await t.api.revokeSession(current.id);
    expect(await t.api.getSession(new Headers({ cookie }))).toBeNull();
    expect(await t.api.revokeAllSessions(t.user.id)).toBe(1);
    expect(await t.api.listSessions(t.user.id)).toEqual([]);
  });

  it("has no token routes and ignores bearer tokens", async () => {
    const t = await setup();
    expect((await t.call("POST", "/refresh", { body: { refreshToken: "x" } })).status).toBe(404);
    expect((await t.call("GET", "/jwks")).status).toBe(404);
    expect(await t.api.getSession(new Headers(bearer("x")))).toBeNull();
  });
});

describe("jwt sessions", () => {
  const strategy = { strategy: "jwt" } as const;

  it("returns tokens, sets no cookie and accepts the access token", async () => {
    const t = await setup(strategy);
    const response = await t.call("POST", "/trust");
    expect(response.headers.get("set-cookie")).toBeNull();
    const { tokens } = await response.json();
    expect(tokens).toMatchObject({ tokenType: "Bearer", expiresIn: 900 });
    const session = await t.api.getSession(new Headers(bearer(tokens.accessToken)));
    expect(session?.user.id).toBe(t.user.id);
    expect(await t.api.verifyAccessToken(tokens.accessToken)).toMatchObject({
      sub: t.user.id,
      sid: session!.session.id,
      amr: ["trust"],
      iss: ORIGIN,
      aud: ORIGIN,
    });
  });

  it("rejects expired, tampered and foreign tokens", async () => {
    const t = await setup(strategy);
    const other = await setup(strategy, { secret: "another-secret-that-is-long-enough-99" });
    const { accessToken, refreshToken } = await t.tokens();
    expect(await other.api.verifyAccessToken(accessToken)).toBeNull();
    expect(await t.api.verifyAccessToken(refreshToken)).toBeNull();
    const [header, payload, signature] = accessToken.split(".") as [string, string, string];
    const claims = JSON.parse(atob(payload));
    const forged = btoa(JSON.stringify({ ...claims, sub: "admin" })).replace(/=/g, "");
    expect(await t.api.verifyAccessToken(`${header}.${forged}.${signature}`)).toBeNull();
    const none = btoa('{"alg":"none","typ":"at+jwt"}').replace(/=/g, "");
    expect(await t.api.verifyAccessToken(`${none}.${payload}.`)).toBeNull();
    advance(901);
    expect(await t.api.verifyAccessToken(accessToken)).toBeNull();
    expect(await t.api.getSession(new Headers(bearer(accessToken)))).toBeNull();
  });

  it("rejects the access token of a revoked session in getSession only", async () => {
    const t = await setup(strategy);
    const { accessToken } = await t.tokens();
    await t.api.revokeAllSessions(t.user.id);
    expect(await t.api.getSession(new Headers(bearer(accessToken)))).toBeNull();
    expect(await t.api.verifyAccessToken(accessToken)).not.toBeNull();
  });

  it("rotates refresh tokens", async () => {
    const t = await setup(strategy);
    const first = await t.tokens();
    const refresh = async (refreshToken: string) =>
      (await (await t.call("POST", "/refresh", { body: { refreshToken } })).json()).tokens;
    const second = await refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    const third = await refresh(second.refreshToken);
    expect(await t.api.getSession(new Headers(bearer(third.accessToken)))).not.toBeNull();
    expect(await t.api.listSessions(t.user.id)).toHaveLength(1);
  });

  it("ends the session when an old refresh token is reused", async () => {
    const t = await setup(strategy);
    const first = await t.tokens();
    const refresh = (refreshToken: string) =>
      t.call("POST", "/refresh", { body: { refreshToken } });
    const { tokens: second } = await (await refresh(first.refreshToken)).json();
    advance(11);
    const reused = await refresh(first.refreshToken);
    expect([reused.status, await code(reused)]).toEqual([401, "REFRESH_TOKEN_REUSED"]);
    expect(await code(await refresh(second.refreshToken))).toBe("INVALID_REFRESH_TOKEN");
    expect(await t.api.getSession(new Headers(bearer(second.accessToken)))).toBeNull();
  });

  it("catches a token two rotations old, even within the grace period", async () => {
    const t = await setup(strategy);
    const first = await t.tokens();
    const refresh = (refreshToken: string) =>
      t.call("POST", "/refresh", { body: { refreshToken } });
    const { tokens: second } = await (await refresh(first.refreshToken)).json();
    await refresh(second.refreshToken);
    expect(await code(await refresh(first.refreshToken))).toBe("REFRESH_TOKEN_REUSED");
  });

  it("lets one of two concurrent refreshes win and keeps the session", async () => {
    const t = await setup(strategy);
    const { refreshToken } = await t.tokens();
    const responses = await Promise.all(
      [1, 2].map(() => t.call("POST", "/refresh", { body: { refreshToken } })),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await t.api.listSessions(t.user.id)).toHaveLength(1);
  });

  it("rejects expired and forged refresh tokens without ending other sessions", async () => {
    const t = await setup({ strategy: "jwt", refreshTokenTTL: 100 });
    const { refreshToken } = await t.tokens();
    const forged = `${refreshToken.split(".")[0]}.guess.guess`;
    const refresh = (token: string) =>
      t.call("POST", "/refresh", { body: { refreshToken: token } });
    expect(await code(await refresh(forged))).toBe("INVALID_REFRESH_TOKEN");
    expect(await t.api.listSessions(t.user.id)).toHaveLength(1);
    advance(101);
    expect(await code(await refresh(refreshToken))).toBe("INVALID_REFRESH_TOKEN");
  });

  it("signs out with the refresh token when the access token has expired", async () => {
    const t = await setup(strategy);
    const { refreshToken } = await t.tokens();
    await t.call("POST", "/sign-out", { body: { refreshToken } });
    expect(await t.api.listSessions(t.user.id)).toEqual([]);
  });
});

describe("RS256", () => {
  async function keyPair(kid: string) {
    const pair = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );
    const { exportPKCS8, exportSPKI } = await import("jose");
    return {
      kid,
      privateKey: await exportPKCS8(pair.privateKey),
      publicKey: await exportSPKI(pair.publicKey),
    };
  }

  it("publishes only public keys, which verify the tokens", async () => {
    const t = await setup({ strategy: "jwt", algorithm: "RS256", keys: [await keyPair("k1")] });
    const { accessToken } = await t.tokens();
    const response = await t.call("GET", "/jwks");
    const jwks = await response.json();
    expect(response.headers.get("cache-control")).toContain("max-age");
    expect(jwks.keys[0]).toMatchObject({ kid: "k1", alg: "RS256", kty: "RSA" });
    expect(jwks.keys[0]).not.toHaveProperty("d");
    const { createLocalJWKSet, jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(accessToken, createLocalJWKSet(jwks));
    expect(payload.sub).toBe(t.user.id);
  });

  it("still accepts tokens signed with a retired key", async () => {
    const [old, next] = [await keyPair("old"), await keyPair("next")];
    const before = await setup({ strategy: "jwt", algorithm: "RS256", keys: [old] });
    const after = await setup({ strategy: "jwt", algorithm: "RS256", keys: [next, old] });
    const gone = await setup({ strategy: "jwt", algorithm: "RS256", keys: [next] });
    const { accessToken } = await before.tokens();
    expect(await after.api.verifyAccessToken(accessToken)).not.toBeNull();
    expect(await gone.api.verifyAccessToken(accessToken)).toBeNull();
  });

  it("needs keys", async () => {
    await expect(setup({ strategy: "jwt", algorithm: "RS256" })).rejects.toThrow(/keys/);
  });
});

describe("hybrid sessions", () => {
  it("sets a cookie by default and returns tokens on request", async () => {
    const t = await setup({ strategy: "hybrid" });
    const cookie = await t.cookie();
    expect(await t.api.getSession(new Headers({ cookie }))).not.toBeNull();
    const tokens = await t.tokens({ "x-auth-mode": "token" });
    expect(await t.api.getSession(new Headers(bearer(tokens.accessToken)))).not.toBeNull();
  });

  it("does not fall back to the cookie when the bearer token is bad", async () => {
    const t = await setup({ strategy: "hybrid" });
    const cookie = await t.cookie();
    expect(await t.api.getSession(new Headers({ cookie, ...bearer("bad") }))).toBeNull();
  });
});
