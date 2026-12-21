import { createAuth } from "@authkit-js/core";
import type { DatabaseAdapter, EmailMessage, SessionConfig, TokenPair } from "@authkit-js/core";
import { argon2Hasher, password } from "@authkit-js/password";
import { describe, expect, it } from "vitest";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "correct horse battery";
const TOKEN_MODE = { "x-auth-mode": "token" };

type Headers_ = Record<string, string>;

/** A small app that is only used over HTTP, the way a browser or a mobile app would. */
function createApp(adapter: DatabaseAdapter, session: SessionConfig, verifyEmail: boolean) {
  const inbox: EmailMessage[] = [];
  const tasks: Promise<unknown>[] = [];
  const auth = createAuth({
    secret: "login-modes-secret-that-is-long-enough",
    baseURL: ORIGIN,
    adapter,
    session,
    rateLimit: false,
    background: (task) => void tasks.push(task),
    email: { sendEmail: async (message) => void inbox.push(message) },
    plugins: [
      password({
        username: true,
        requireEmailVerification: verifyEmail,
        hasher: argon2Hasher({ memoryCost: 1024, timeCost: 1 }),
      }),
    ],
  });

  async function call(method: "GET" | "POST", path: string, body?: object, headers: Headers_ = {}) {
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method,
        headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
        body: body && JSON.stringify(body),
      }),
    );
    return {
      status: response.status,
      setCookie: response.headers.get("set-cookie"),
      body: await response.json(),
    };
  }
  type Reply = Awaited<ReturnType<typeof call>>;

  const name = `m${crypto.randomUUID().slice(0, 8)}`;
  const user = { email: `${name}@example.com`, username: name };

  return {
    call,
    user,
    signUp: (headers?: Headers_) =>
      call("POST", "/sign-up/email", { ...user, password: PASSWORD, name: "Ann" }, headers),
    signIn: (by: "email" | "username", headers?: Headers_) =>
      call("POST", "/sign-in/email", { [by]: user[by], password: PASSWORD }, headers),
    async verifyEmail() {
      await Promise.all(tasks.splice(0));
      const url = new URL(/http\S+/.exec(inbox.at(-1)!.text)![0]);
      return call("POST", "/verify-email", { token: url.searchParams.get("token") });
    },
    /** The email of whoever these headers belong to, or null when signed out. */
    async whoAmI(headers: Headers_): Promise<string | null> {
      const { status, body } = await call("GET", "/session", undefined, headers);
      expect(status).toBe(200);
      return body.user?.email ?? null;
    },
    /** Checks that a reply signs in with a cookie only, and returns the headers to send back. */
    expectCookie(reply: Reply): Headers_ {
      expect(reply).toMatchObject({ status: 200, body: { user: { email: user.email } } });
      expect(reply.body).not.toHaveProperty("tokens");
      expect(reply.setCookie).toMatch(/^auth\.session=[\w-]+;.*HttpOnly/);
      return { cookie: reply.setCookie!.split(";")[0]! };
    },
    /** Checks that a reply signs in with tokens only, and returns them. */
    expectTokens(reply: Reply): TokenPair {
      expect(reply).toMatchObject({ status: 200, setCookie: null });
      expect(reply.body.tokens).toMatchObject({ tokenType: "Bearer", expiresIn: 900 });
      return reply.body.tokens;
    },
  };
}
type App = ReturnType<typeof createApp>;

const bearer = (tokens: TokenPair) => ({ authorization: `Bearer ${tokens.accessToken}` });

async function checkCookieSession(app: App, signedUp: Headers_ | null) {
  if (signedUp) expect(await app.whoAmI(signedUp)).toBe(app.user.email);
  const first = app.expectCookie(await app.signIn("email"));
  const second = app.expectCookie(await app.signIn("username"));
  expect(await app.whoAmI(first)).toBe(app.user.email);

  // `updateAge` is 0 in these tests, so every read extends the session.
  const renewed = await app.call("GET", "/session", undefined, first);
  expect(renewed.setCookie).toContain(first.cookie);

  // Signing out ends this session, and only this one.
  const out = await app.call("POST", "/sign-out", {}, first);
  expect(out.setCookie).toContain("Max-Age=0");
  expect(await app.whoAmI(first)).toBeNull();
  expect(await app.whoAmI(second)).toBe(app.user.email);
}

async function checkTokenSession(app: App, signedUp: TokenPair | null, mode?: Headers_) {
  if (signedUp) expect(await app.whoAmI(bearer(signedUp))).toBe(app.user.email);
  const first = app.expectTokens(await app.signIn("email", mode));
  const second = app.expectTokens(await app.signIn("username", mode));
  expect(await app.whoAmI(bearer(first))).toBe(app.user.email);

  const refresh = (tokens: TokenPair) =>
    app.call("POST", "/refresh", { refreshToken: tokens.refreshToken });
  const rotated = app.expectTokens(await refresh(first));
  expect(rotated.refreshToken).not.toBe(first.refreshToken);
  const latest = app.expectTokens(await refresh(rotated));
  expect(await app.whoAmI(bearer(latest))).toBe(app.user.email);

  // A token from two rotations ago can only be a stolen copy, so the session ends.
  expect(await refresh(first)).toMatchObject({
    status: 401,
    body: { error: { code: "REFRESH_TOKEN_REUSED" } },
  });
  expect(await app.whoAmI(bearer(latest))).toBeNull();
  expect((await refresh(latest)).status).toBe(401);

  // Signing out ends the other session.
  expect(await app.whoAmI(bearer(second))).toBe(app.user.email);
  await app.call("POST", "/sign-out", { refreshToken: second.refreshToken });
  expect(await app.whoAmI(bearer(second))).toBeNull();
  expect((await refresh(second)).status).toBe(401);
}

/**
 * Signs up and signs in over HTTP in every login mode: `session`, `jwt` and `hybrid`. Each runs
 * with and without email verification, and by email and by username.
 */
export function loginModes(create: () => DatabaseAdapter) {
  describe.each([
    { verification: "required", verify: true },
    { verification: "off", verify: false },
  ])("email verification $verification", ({ verify }) => {
    /** Signs up. Returns the reply when that signs the user in, or null when it must not. */
    async function signUp(app: App, headers?: Headers_) {
      const reply = await app.signUp(headers);
      if (!verify) return reply;
      expect(reply).toMatchObject({
        status: 200,
        setCookie: null,
        body: { status: "verification_required" },
      });
      expect((await app.signIn("email", headers)).body.error.code).toBe("EMAIL_NOT_VERIFIED");
      expect((await app.verifyEmail()).status).toBe(200);
      return null;
    }

    it("signs up and in with cookies (session)", async () => {
      const app = createApp(create(), { strategy: "session", updateAge: 0 }, verify);
      const reply = await signUp(app);
      await checkCookieSession(app, reply && app.expectCookie(reply));
    });

    it("signs up and in with tokens (jwt)", async () => {
      const app = createApp(create(), { strategy: "jwt" }, verify);
      const reply = await signUp(app);
      await checkTokenSession(app, reply && app.expectTokens(reply));
    });

    it("signs up and in with cookies and tokens together (hybrid)", async () => {
      const app = createApp(create(), { strategy: "hybrid", cookie: { updateAge: 0 } }, verify);
      const reply = await signUp(app, TOKEN_MODE);
      const cookie = app.expectCookie(await app.signIn("email"));
      await checkTokenSession(app, reply && app.expectTokens(reply), TOKEN_MODE);
      expect(await app.whoAmI(cookie)).toBe(app.user.email);

      const tokens = app.expectTokens(await app.signIn("email", TOKEN_MODE));
      await checkCookieSession(app, cookie);
      expect(await app.whoAmI(bearer(tokens))).toBe(app.user.email);
    });
  });
}
