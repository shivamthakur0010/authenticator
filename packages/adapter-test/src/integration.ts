import { createAuth } from "@authkit-js/core";
import type { DatabaseAdapter, EmailMessage } from "@authkit-js/core";
import { argon2Hasher, password } from "@authkit-js/password";
import { expect, it } from "vitest";
import { loginModes } from "./login-modes.js";

/** The plugins whose tables and columns `adapterIntegration` needs. */
export const integrationPlugins = () => [password({ username: true })];

/**
 * Runs real sign-up, sign-in, lockout, token refresh and password reset against an adapter, and
 * signs in over HTTP in the `session`, `jwt` and `hybrid` modes.
 * Call it inside a Vitest test file. The tables must match `integrationPlugins()`.
 */
export function adapterIntegration(create: () => DatabaseAdapter) {
  loginModes(create);

  it("supports every password and session flow", async () => {
    const inbox: EmailMessage[] = [];
    const tasks: Promise<unknown>[] = [];
    const auth = createAuth({
      secret: "integration-secret-that-is-long-enough",
      baseURL: "http://localhost:3000",
      adapter: create(),
      session: { strategy: "jwt" },
      rateLimit: false,
      background: (task) => void tasks.push(task),
      email: { sendEmail: async (message) => void inbox.push(message) },
      plugins: [
        password({
          username: true,
          lockout: { maxAttempts: 3 },
          hasher: argon2Hasher({ memoryCost: 1024, timeCost: 1 }),
        }),
      ],
    });
    const settle = () => Promise.all(tasks.splice(0));
    const lastToken = () =>
      new URL(/http\S+/.exec(inbox.at(-1)!.text)![0]).searchParams.get("token")!;
    const api = auth.api.password;
    const name = `u${crypto.randomUUID().slice(0, 8)}`;
    const email = `${name}@example.com`;
    const credentials = { username: name, password: "correct horse battery" };

    // Sign up and verify.
    await api.signUp({ email, ...credentials });
    await settle();
    await expect(api.signIn(credentials)).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    await api.verifyEmail({ token: lastToken() });

    // Sign in, then use and rotate the tokens.
    const signedIn = await api.signIn({
      email: email.toUpperCase(),
      password: credentials.password,
    });
    if (signedIn.status !== "complete") throw new Error("expected a session");
    const bearer = (token: string) => new Headers({ authorization: `Bearer ${token}` });
    const session = await auth.api.getSession(bearer(signedIn.tokens!.accessToken));
    expect(session?.user).toMatchObject({ email, username: name });
    expect(session?.session.amr).toEqual(["pwd"]);

    const refresh = (refreshToken: string) =>
      auth.handler(
        new Request("http://localhost:3000/api/auth/refresh", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        }),
      );
    const rotated = await refresh(signedIn.tokens!.refreshToken);
    expect(rotated.status).toBe(200);
    const { tokens } = await rotated.json();
    expect(await auth.api.getSession(bearer(tokens.accessToken))).not.toBeNull();

    // Lock the account.
    for (let i = 0; i < 3; i++) {
      await expect(api.signIn({ ...credentials, password: "wrong" })).rejects.toMatchObject({
        code: "INVALID_CREDENTIALS",
      });
    }
    await expect(api.signIn(credentials)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });

    // A reset lifts the lock and ends every session.
    await api.forgotPassword({ email });
    await settle();
    await api.resetPassword({ token: lastToken(), newPassword: "a brand new password" });
    expect(await auth.api.getSession(bearer(tokens.accessToken))).toBeNull();
    const again = await api.signIn({ ...credentials, password: "a brand new password" });
    expect(again.status).toBe("complete");
  });
}
