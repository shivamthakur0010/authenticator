import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryAdapter } from "@yourscope/auth-adapter-memory";
import { createAuth } from "@yourscope/auth-core";
import type { AuthConfig, EmailMessage } from "@yourscope/auth-core";
import { argon2Hasher, bcryptHasher, password } from "../src/index.js";
import type { PasswordOptions } from "../src/index.js";

const ORIGIN = "http://localhost:3000";
const EMAIL = "ann@example.com";
const PASSWORD = "correct horse battery";
const fast = argon2Hasher({ memoryCost: 1024, timeCost: 1 });

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());
const advance = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

function setup(options: PasswordOptions = {}, config: Partial<Omit<AuthConfig, "plugins">> = {}) {
  const adapter = memoryAdapter();
  const inbox: EmailMessage[] = [];
  const onError = vi.fn();
  const tasks: Promise<unknown>[] = [];
  const auth = createAuth({
    secret: "test-secret-that-is-long-enough-123456",
    baseURL: ORIGIN,
    adapter,
    rateLimit: false,
    onError,
    background: (task) => void tasks.push(task),
    email: { sendEmail: async (message) => void inbox.push(message) },
    ...config,
    plugins: [password({ hasher: fast, ...options })],
  });

  async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
    const response = await auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    );
    await Promise.all(tasks.splice(0));
    const data = await response.json();
    return {
      status: response.status,
      data,
      code: data.error?.code,
      cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
    };
  }
  const lastToken = () =>
    new URL(/http\S+/.exec(inbox.at(-1)!.text)![0]).searchParams.get("token")!;
  const signUp = (body: object = {}) =>
    post("/sign-up/email", { email: EMAIL, password: PASSWORD, ...body });
  const signIn = (body: object = {}) =>
    post("/sign-in/email", { email: EMAIL, password: PASSWORD, ...body });

  return {
    auth,
    adapter,
    inbox,
    onError,
    post,
    lastToken,
    signUp,
    signIn,
    async verified(body: object = {}) {
      await signUp(body);
      await post("/verify-email", { token: lastToken() });
      inbox.length = 0;
    },
    async account() {
      const user = (await adapter.getUserByEmail(EMAIL))!;
      return (await adapter.getAccount("password", user.id))!;
    },
  };
}

describe("sign-up and verification", () => {
  it("asks for verification, then lets the user in", async () => {
    const t = setup();
    const up = await t.signUp({ email: " Ann@Example.com", name: "Ann" });
    expect([up.status, up.data, up.cookie]).toEqual([200, { status: "verification_required" }, ""]);
    expect(t.inbox[0]!.to).toBe(EMAIL);
    expect((await t.signIn()).code).toBe("EMAIL_NOT_VERIFIED");

    const token = t.lastToken();
    expect((await t.post("/verify-email", { token })).data.user.emailVerified).toBeTruthy();
    expect((await t.post("/verify-email", { token })).code).toBe("INVALID_TOKEN");
    const signedIn = await t.signIn();
    expect(signedIn.data).toMatchObject({
      status: "complete",
      user: { email: EMAIL, name: "Ann" },
    });
    expect(signedIn.data.session.amr).toEqual(["pwd"]);
    expect(JSON.stringify(signedIn.data)).not.toMatch(/hash/i);
    expect(signedIn.cookie).toContain("auth.session=");
  });

  it("stores an argon2id hash", async () => {
    const t = setup({ hasher: undefined });
    await t.signUp();
    expect((await t.account()).passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("answers the same for a registered address, and tells its owner", async () => {
    const t = setup();
    await t.verified();
    const again = await t.signUp({ password: "attacker password" });
    expect([again.status, again.data]).toEqual([200, { status: "verification_required" }]);
    expect(t.inbox[0]!.subject).toBe("You already have an account");
    expect((await t.signIn()).status).toBe(200);
  });

  it("lets the newest sign-up win while the address is unverified", async () => {
    const t = setup();
    await t.signUp({ password: "attacker password" });
    const attackerToken = t.lastToken();
    await t.signUp();
    expect((await t.post("/verify-email", { token: attackerToken })).code).toBe("INVALID_TOKEN");
    await t.post("/verify-email", { token: t.lastToken() });
    expect((await t.signIn({ password: "attacker password" })).code).toBe("INVALID_CREDENTIALS");
    expect((await t.signIn()).status).toBe(200);
  });

  it("expires and resends verification links", async () => {
    const t = setup({ verifyEmailTTL: 60 });
    await t.signUp();
    const old = t.lastToken();
    advance(61);
    expect((await t.post("/verify-email", { token: old })).code).toBe("INVALID_TOKEN");
    await t.post("/send-verification-email", { email: EMAIL });
    expect((await t.post("/verify-email", { token: t.lastToken() })).status).toBe(200);
    t.inbox.length = 0;
    for (const email of [EMAIL, "nobody@example.com"]) {
      const response = await t.post("/send-verification-email", { email });
      expect(response.data).toEqual({ success: true });
    }
    expect(t.inbox).toEqual([]);
  });

  it("signs in at once when verification is optional", async () => {
    const t = setup({ requireEmailVerification: false });
    const up = await t.signUp();
    expect(up.data.status).toBe("complete");
    expect(up.cookie).toContain("auth.session=");
    expect((await t.signUp()).code).toBe("EMAIL_TAKEN");
    expect((await t.signIn()).status).toBe(200);
  });

  it("creates one user when the same sign-up arrives twice at once", async () => {
    const t = setup({ requireEmailVerification: false });
    const results = await Promise.all([t.signUp(), t.signUp()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("applies the policy and validates input", async () => {
    const t = setup({
      policy: {
        minLength: 10,
        requireNumber: true,
        validate: (value) => (value.includes("password") ? "Too common." : null),
      },
    });
    const weak = await t.signUp({ password: "short" });
    expect(weak.code).toBe("WEAK_PASSWORD");
    expect(weak.data.error.details.requirements).toHaveLength(2);
    expect((await t.signUp({ password: "password12345" })).code).toBe("WEAK_PASSWORD");
    expect((await t.signUp({ email: "nope" })).code).toBe("VALIDATION_ERROR");
    expect((await t.signUp({ password: "long enough 1" })).status).toBe(200);
  });

  it("ignores attempts to set other columns", async () => {
    const t = setup();
    await t.signUp({ emailVerified: new Date(), role: "admin" });
    const user = await t.adapter.getUserByEmail(EMAIL);
    expect(user!.emailVerified).toBeNull();
    expect(user).not.toHaveProperty("role");
  });

  it("needs an email sender when verification is required", () => {
    expect(() => setup({}, { email: undefined })).toThrow(/requireEmailVerification/);
  });

  it("limits how many emails one address gets", async () => {
    const t = setup({}, { rateLimit: { max: 1000 } });
    await t.signUp();
    for (let i = 0; i < 8; i++) await t.post("/forgot-password", { email: EMAIL });
    expect(t.inbox).toHaveLength(5);
  });

  it("reports a failed email without failing the sign-up", async () => {
    const sendEmail = () => Promise.reject(new Error("smtp down"));
    const t = setup({}, { email: { sendEmail } });
    expect((await t.signUp()).status).toBe(200);
    expect(t.onError).toHaveBeenCalledOnce();
  });
});

describe("usernames", () => {
  it("signs in by username, ignoring case", async () => {
    const t = setup({ username: true });
    await t.verified({ username: "Ann_1" });
    const response = await t.signIn({ email: undefined, username: "aNN_1" });
    expect(response.data.user.username).toBe("ann_1");
    expect((await t.signUp({ email: "b@example.com", username: "ann_1" })).code).toBe(
      "USERNAME_TAKEN",
    );
    expect((await t.signUp({ email: "b@example.com", username: "a@b.co" })).code).toBe(
      "VALIDATION_ERROR",
    );
    expect((await t.signIn({ username: "ann_1" })).code).toBe("VALIDATION_ERROR");
  });

  it("is off by default", async () => {
    const t = setup();
    expect((await t.signUp({ username: "ann" })).code).toBe("BAD_REQUEST");
    expect((await t.signIn({ email: undefined, username: "ann" })).code).toBe(
      "INVALID_CREDENTIALS",
    );
  });
});

describe("sign-in failures and lockout", () => {
  it("answers the same for a wrong password and an unknown user", async () => {
    const t = setup();
    await t.verified();
    const wrong = await t.signIn({ password: "wrong" });
    const unknown = await t.signIn({ email: "nobody@example.com" });
    expect([wrong.status, wrong.data]).toEqual([unknown.status, unknown.data]);
    expect(wrong.code).toBe("INVALID_CREDENTIALS");
  });

  it("locks after too many failures, then unlocks with a fresh count", async () => {
    const onLockout = vi.fn();
    const t = setup({ lockout: { maxAttempts: 3, duration: 60, onLockout } });
    await t.verified();
    for (let i = 0; i < 3; i++) await t.signIn({ password: "wrong" });
    expect((await t.signIn()).code).toBe("INVALID_CREDENTIALS");
    expect(onLockout).toHaveBeenCalledOnce();
    advance(61);
    await t.signIn({ password: "wrong" });
    expect((await t.signIn()).status).toBe(200);
  });

  it("forgets failures after a successful sign-in", async () => {
    const t = setup({ lockout: { maxAttempts: 2 } });
    await t.verified();
    for (let i = 0; i < 3; i++) {
      await t.signIn({ password: "wrong" });
      expect((await t.signIn()).status).toBe(200);
    }
  });

  it("does not let parallel guesses past the limit", async () => {
    const verify = vi.fn(fast.verify);
    const t = setup({ hasher: { ...fast, verify }, lockout: { maxAttempts: 3 } });
    await t.verified();
    const { passwordHash } = await t.account();
    await Promise.all(Array.from({ length: 10 }, () => t.signIn({ password: "wrong" })));
    expect(verify.mock.calls.filter(([hash]) => hash === passwordHash)).toHaveLength(3);
    expect((await t.signIn()).code).toBe("INVALID_CREDENTIALS");
  });

  it("can be turned off", async () => {
    const t = setup({ lockout: false });
    await t.verified();
    for (let i = 0; i < 7; i++) await t.signIn({ password: "wrong" });
    expect((await t.signIn()).status).toBe(200);
  });
});

describe("forgot and reset password", () => {
  it("resets once, ends sessions, lifts the lock and verifies the address", async () => {
    const t = setup({ lockout: { maxAttempts: 1 } });
    await t.verified();
    const { cookie } = await t.signIn();
    await t.signIn({ password: "wrong" });
    await t.post("/forgot-password", { email: EMAIL });
    const token = t.lastToken();

    const weak = await t.post("/reset-password", { token, newPassword: "x" });
    expect(weak.code).toBe("WEAK_PASSWORD");
    const newPassword = "a brand new password";
    expect((await t.post("/reset-password", { token, newPassword })).status).toBe(200);
    expect((await t.post("/reset-password", { token, newPassword })).code).toBe("INVALID_TOKEN");
    expect(await t.auth.api.getSession(new Headers({ cookie }))).toBeNull();
    expect((await t.signIn({ password: newPassword })).status).toBe(200);
    expect((await t.signIn()).code).toBe("INVALID_CREDENTIALS");
  });

  it("verifies an unverified address", async () => {
    const t = setup();
    await t.signUp();
    await t.post("/forgot-password", { email: EMAIL });
    await t.post("/reset-password", { token: t.lastToken(), newPassword: PASSWORD });
    expect((await t.signIn()).status).toBe(200);
  });

  it("expires, and cannot be swapped with a verification token", async () => {
    const t = setup({ resetPasswordTTL: 60 });
    await t.signUp();
    const verifyToken = t.lastToken();
    const reset = (token: string) =>
      t.post("/reset-password", { token, newPassword: "another password" });
    expect((await reset(verifyToken)).code).toBe("INVALID_TOKEN");
    await t.post("/forgot-password", { email: EMAIL });
    advance(61);
    expect((await reset(t.lastToken())).code).toBe("INVALID_TOKEN");
  });

  it("does not reveal unknown addresses", async () => {
    const t = setup();
    const response = await t.post("/forgot-password", { email: "nobody@example.com" });
    expect([response.status, response.data]).toEqual([200, { success: true }]);
    expect(t.inbox).toEqual([]);
  });

  it("says so when no email sender is configured", async () => {
    const t = setup({ requireEmailVerification: false }, { email: undefined });
    const response = await t.post("/forgot-password", { email: EMAIL });
    expect([response.status, response.code]).toEqual([501, "EMAIL_NOT_CONFIGURED"]);
  });
});

describe("change password", () => {
  const newPassword = "a brand new password";

  it("needs the current password and ends the other sessions", async () => {
    const t = setup();
    await t.verified();
    const [{ cookie }, other] = [await t.signIn(), await t.signIn()];
    const change = (currentPassword: string, headers = {}) =>
      t.post("/change-password", { currentPassword, newPassword }, headers);
    expect((await change(PASSWORD)).code).toBe("UNAUTHORIZED");
    expect((await change("wrong", { cookie })).code).toBe("INVALID_CREDENTIALS");
    expect((await change(PASSWORD, { cookie })).status).toBe(200);
    expect(await t.auth.api.getSession(new Headers({ cookie }))).not.toBeNull();
    expect(await t.auth.api.getSession(new Headers({ cookie: other.cookie }))).toBeNull();
    expect((await t.signIn({ password: newPassword })).status).toBe(200);
  });

  it("cancels reset links sent earlier", async () => {
    const t = setup();
    await t.verified();
    const { cookie } = await t.signIn();
    await t.post("/forgot-password", { email: EMAIL });
    await t.post("/change-password", { currentPassword: PASSWORD, newPassword }, { cookie });
    const reset = await t.post("/reset-password", { token: t.lastToken(), newPassword: PASSWORD });
    expect(reset.code).toBe("INVALID_TOKEN");
  });

  it("works with bearer tokens", async () => {
    const t = setup({}, { session: { strategy: "jwt" } });
    await t.verified();
    const { accessToken } = (await t.signIn()).data.tokens;
    const headers = { authorization: `Bearer ${accessToken}` };
    const body = { currentPassword: PASSWORD, newPassword };
    expect((await t.post("/change-password", body, headers)).status).toBe(200);
  });
});

describe("hashers", () => {
  it("supports bcrypt and refuses what it would truncate", async () => {
    const t = setup({ hasher: bcryptHasher({ cost: 4 }) });
    await t.verified();
    expect((await t.account()).passwordHash).toMatch(/^\$2b\$04\$/);
    expect((await t.signIn()).status).toBe(200);
    expect((await t.signUp({ password: "x".repeat(73) })).code).toBe("WEAK_PASSWORD");
  });

  it("upgrades legacy hashes at sign-in", async () => {
    const bcrypt = bcryptHasher({ cost: 4 });
    const t = setup({ legacyHashers: [bcrypt] });
    await t.verified();
    const { id } = await t.account();
    await t.adapter.updateAccount(id, { passwordHash: await bcrypt.hash(PASSWORD) });
    expect((await t.signIn({ password: "wrong" })).status).toBe(401);
    expect((await t.signIn()).status).toBe(200);
    expect((await t.account()).passwordHash).toMatch(/^\$argon2id/);
    expect((await t.signIn()).status).toBe(200);
  });
});

it("exposes a typed server API", async () => {
  const t = setup({ requireEmailVerification: false });
  const result = await t.auth.api.password.signUp({ email: EMAIL, password: PASSWORD });
  expect(result.status).toBe("complete");
  if (result.status === "complete") {
    const headers = new Headers({ cookie: result.headers.get("set-cookie")!.split(";")[0]! });
    expect((await t.auth.api.getSession(headers))?.user.email).toBe(EMAIL);
  }
});
