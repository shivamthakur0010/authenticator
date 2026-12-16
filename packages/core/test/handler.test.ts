import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { memoryAdapter } from "../../adapter-memory/src/index.js";
import { createAuth, definePlugin, defineRoute, json, memoryRateLimitStore } from "../src/index.js";
import { constantTimeEqual } from "../src/security/crypto.js";
import { code, ORIGIN, SECRET, setup } from "./helpers.js";

const echo = definePlugin({
  id: "echo",
  routes: [
    defineRoute({
      method: "POST",
      path: "/echo",
      body: z.object({ text: z.string() }),
      handler: async ({ body }) => json(body),
    }),
    defineRoute({
      method: "GET",
      path: "/private",
      auth: true,
      handler: async ({ session }) => json({ id: session.user.id }),
    }),
    defineRoute({
      method: "GET",
      path: "/crash",
      handler: () => Promise.reject(new Error("db password is hunter2")),
    }),
  ],
});

describe("handler", () => {
  it("routes requests", async () => {
    const t = await setup(undefined, { plugins: [echo] });
    expect((await t.call("GET", "/nope")).status).toBe(404);
    expect((await t.call("GET", "/echo")).status).toBe(405);
    expect((await t.auth.handler(new Request(`${ORIGIN}/api/authx/session`))).status).toBe(404);
    const ok = await t.call("POST", "/echo/", { body: { text: "hi" } });
    expect(await ok.json()).toEqual({ text: "hi" });
    expect(ok.headers.get("cache-control")).toBe("no-store");
  });

  it("validates bodies", async () => {
    const t = await setup(undefined, { plugins: [echo] });
    const invalid = await t.call("POST", "/echo", { body: { text: 1 } });
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error.details.fields[0].path).toBe("text");
    const raw = (body: string, type: string) =>
      t.auth.handler(
        new Request(`${ORIGIN}/api/auth/echo`, {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": type },
          body,
        }),
      );
    expect(await code(await raw("{", "application/json"))).toBe("BAD_REQUEST");
    expect(await code(await raw('{"text":"x"}', "text/plain"))).toBe("UNSUPPORTED_MEDIA_TYPE");
    const large = JSON.stringify({ text: "x".repeat(200_000) });
    expect(await code(await raw(large, "application/json"))).toBe("PAYLOAD_TOO_LARGE");
  });

  it("protects routes marked auth", async () => {
    const t = await setup(undefined, { plugins: [echo] });
    expect((await t.call("GET", "/private")).status).toBe(401);
    const response = await t.call("GET", "/private", { headers: { cookie: await t.cookie() } });
    expect(await response.json()).toEqual({ id: t.user.id });
  });

  it("hides unexpected errors but reports them", async () => {
    const onError = vi.fn();
    const t = await setup(undefined, { plugins: [echo], onError });
    const response = await t.call("GET", "/crash");
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("hunter2");
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe("csrf", () => {
  const post = (
    t: Awaited<ReturnType<typeof setup>>,
    path: string,
    headers: Record<string, string>,
  ) => t.auth.handler(new Request(`${ORIGIN}/api/auth${path}`, { method: "POST", headers }));

  it("rejects untrusted, null and missing origins", async () => {
    const t = await setup();
    const cookie = await t.cookie();
    const attempts: Record<string, string>[] = [
      { cookie, origin: "https://evil.example" },
      { cookie, origin: "null" },
      { cookie },
      { cookie, authorization: "Bearer x" },
      { origin: "https://evil.example" },
      { "sec-fetch-site": "cross-site" },
    ];
    for (const headers of attempts) {
      expect(await code(await post(t, "/sign-out", headers))).toBe("CSRF_REJECTED");
    }
    expect(await t.api.getSession(new Headers({ cookie }))).not.toBeNull();
  });

  it("allows trusted origins, and non-browser clients without a cookie", async () => {
    const t = await setup(undefined, { trustedOrigins: ["https://app.example.com/"] });
    expect((await post(t, "/trust", { origin: "https://app.example.com" })).status).toBe(200);
    expect((await post(t, "/trust", {})).status).toBe(200);
  });

  it("in hybrid mode, still protects a cookie sent with X-Auth-Mode", async () => {
    const t = await setup({ strategy: "hybrid" });
    const cookie = await t.cookie();
    const evil = { origin: "https://evil.example", "x-auth-mode": "token" };
    expect((await post(t, "/trust", { ...evil, cookie })).status).toBe(403);
    expect((await post(t, "/trust", evil)).status).toBe(200);
  });
});

describe("rate limiting", () => {
  it("limits per client IP", async () => {
    const t = await setup(undefined, { rateLimit: { window: 60, max: 2 } });
    const get = async (ip?: string) => (await t.call("GET", "/session", { ip })).status;
    expect([await get("1.1.1.1"), await get("1.1.1.1"), await get("1.1.1.1")]).toEqual([
      200, 200, 429,
    ]);
    expect(await get("2.2.2.2")).toBe(200);
    expect([await get(), await get(), await get()]).toEqual([200, 200, 200]);
  });

  it("starts again after the window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const store = memoryRateLimitStore();
    await store.hit("k", 10);
    expect((await store.hit("k", 10)).count).toBe(2);
    vi.setSystemTime(Date.now() + 10_001);
    expect((await store.hit("k", 10)).count).toBe(1);
    vi.useRealTimers();
  });
});

describe("plugins and hooks", () => {
  it("runs hooks in order and survives a failing event hook", async () => {
    const events: string[] = [];
    const onError = vi.fn();
    const t = await setup(undefined, {
      onError,
      hooks: {
        beforeUserCreate: (data) => ({ ...data, name: "From hook" }),
        onSignUp: () => {
          events.push("signUp");
          throw new Error("crm is down");
        },
        onSessionCreate: () => void events.push("session"),
        onSignIn: ({ method }) => void events.push(`signIn:${method}`),
        onSignOut: () => void events.push("signOut"),
      },
    });
    expect(t.user.name).toBe("From hook");
    const cookie = await t.cookie();
    await t.call("POST", "/sign-out", { headers: { cookie } });
    expect(events).toEqual(["signUp", "session", "signIn:trust", "signOut"]);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("lets a plugin pause the sign-in", async () => {
    const mfa = definePlugin({
      id: "mfa",
      hooks: {
        beforeSessionCreate: () => ({ type: "totp", token: "t", expiresAt: new Date(0) }),
      },
    });
    const t = await setup(undefined, { plugins: [mfa] });
    const response = await t.call("POST", "/trust");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toMatchObject({
      status: "challenge",
      challenge: { type: "totp" },
    });
    expect(await t.api.listSessions(t.user.id)).toEqual([]);
  });

  it("returns public plugin fields, and hides private and unknown columns", async () => {
    const fields = definePlugin({
      id: "fields",
      schema: {
        extend: { user: { nick: { type: "string" }, pin: { type: "string", private: true } } },
      },
    });
    const t = await setup(undefined, { plugins: [fields] });
    await t.adapter.updateUser(t.user.id, { nick: "ann", pin: "1234", stripeId: "cus_1" });
    const session = await t.api.getSession(new Headers({ cookie: await t.cookie() }));
    expect(session!.user).toMatchObject({ nick: "ann" });
    expect(session!.user).not.toHaveProperty("pin");
    expect(session!.user).not.toHaveProperty("stripeId");
  });

  it("creates neither user nor account when one of them fails", async () => {
    const t = await setup();
    const { ctx } = t.api.trust;
    const account = { providerId: "x", accountId: "same" };
    await ctx.createUser({ email: "b@example.com" }, account);
    await expect(ctx.createUser({ email: "c@example.com" }, account)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(await t.adapter.getUserByEmail("c@example.com")).toBeNull();
  });

  it("issues single-use, replaceable, expiring tokens", async () => {
    const t = await setup();
    const { tokens } = t.api.trust.ctx;
    const options = { purpose: "p", identifier: "i", ttl: 60 };
    const old = await tokens.issue(options);
    const token = await tokens.issue(options);
    expect(await tokens.consume("p", old)).toBeNull();
    expect(await tokens.consume("other", token)).toBeNull();
    expect(await tokens.consume("p", token)).toMatchObject({ identifier: "i" });
    expect(await tokens.consume("p", token)).toBeNull();
    expect(await tokens.consume("p", await tokens.issue({ ...options, ttl: 0 }))).toBeNull();
  });
});

describe("config", () => {
  const base = { secret: SECRET, baseURL: ORIGIN, adapter: memoryAdapter() };

  it("rejects bad settings", () => {
    expect(() => createAuth({ ...base, secret: "short" })).toThrow(/secret/);
    expect(() => createAuth({ ...base, baseURL: "nope" })).toThrow(/baseURL/);
    expect(() => createAuth({ ...base, cookies: { sameSite: "none" } })).toThrow(/secure/);
  });

  it("rejects clashing plugins", () => {
    const same = definePlugin({ id: "echo" });
    const route = definePlugin({ id: "other", routes: echo.routes! });
    const reserved = definePlugin({ id: "getSession" });
    expect(() => createAuth({ ...base, plugins: [echo, same] })).toThrow(/already in use/);
    expect(() => createAuth({ ...base, plugins: [echo, route] })).toThrow(/Two plugins/);
    expect(() => createAuth({ ...base, plugins: [reserved] })).toThrow(/already in use/);
  });
});

it("compares strings in constant time", () => {
  expect(constantTimeEqual("abc", "abc")).toBe(true);
  expect(constantTimeEqual("abc", "abd")).toBe(false);
  expect(constantTimeEqual("abc", "abcd")).toBe(false);
});
