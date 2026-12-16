import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { memoryAdapter } from "@yourscope/auth-adapter-memory";
import { createAuth } from "@yourscope/auth-core";
import type { AuthConfig } from "@yourscope/auth-core";
import { argon2Hasher, password } from "@yourscope/auth-password";
import express5 from "express";
import express4 from "express4";
import { afterEach, describe, expect, it } from "vitest";
import { optionalAuth, requireAuth, toExpressHandler } from "../src/index.js";

const ORIGIN = "http://localhost:3000";
const credentials = { email: "ann@example.com", password: "correct horse battery" };
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

describe.each([
  ["Express 4", express4 as unknown as typeof express5],
  ["Express 5", express5],
])("%s", (_name, express) => {
  async function start(parseJson = false, config: Partial<Omit<AuthConfig, "plugins">> = {}) {
    const auth = createAuth({
      secret: "test-secret-that-is-long-enough-123456",
      baseURL: ORIGIN,
      adapter: memoryAdapter(),
      rateLimit: false,
      ...config,
      plugins: [
        password({
          requireEmailVerification: false,
          hasher: argon2Hasher({ memoryCost: 1024, timeCost: 1 }),
        }),
      ],
    });
    const app = express();
    if (parseJson) app.use(express.json());
    app.use("/api/auth", toExpressHandler(auth));
    app.get("/me", requireAuth(auth), (req, res) => {
      res.json({ email: req.user!.email, userId: req.session!.userId });
    });
    app.get("/maybe", optionalAuth(auth), (req, res) => {
      res.json({ signedIn: !!req.user });
    });
    const server = app.listen(0);
    servers.push(server);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = (path: string, body?: BodyInit | object, headers = {}) =>
      fetch(`${base}/api/auth${path}`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
        ...(body instanceof ReadableStream
          ? { body, duplex: "half" }
          : { body: body && JSON.stringify(body) }),
      } as RequestInit);
    return { base, post };
  }

  it.each([false, true])("signs up, reads the user and signs out (json: %s)", async (parse) => {
    const t = await start(parse);
    const up = await t.post("/sign-up/email", credentials);
    expect(up.status).toBe(200);
    const cookie = up.headers.getSetCookie()[0]!.split(";")[0]!;
    const me = () => fetch(`${t.base}/me`, { headers: { cookie } });
    expect(await (await me()).json()).toMatchObject({ email: credentials.email });
    const maybe = await fetch(`${t.base}/maybe`, { headers: { cookie } });
    expect(await maybe.json()).toEqual({ signedIn: true });
    expect((await t.post("/sign-out", undefined, { cookie })).status).toBe(200);
    const after = await me();
    expect([after.status, (await after.json()).error.code]).toEqual([401, "UNAUTHORIZED"]);
    expect(await (await fetch(`${t.base}/maybe`)).json()).toEqual({ signedIn: false });
  });

  it("passes errors, query strings and unknown paths through", async () => {
    const t = await start();
    expect((await t.post("/sign-in/email", credentials)).status).toBe(401);
    expect((await fetch(`${t.base}/api/auth/session?x=1`)).status).toBe(200);
    expect((await fetch(`${t.base}/api/auth/nope`)).status).toBe(404);
  });

  it("answers 413 to a large streamed body", async () => {
    const t = await start();
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 10) controller.enqueue(new Uint8Array(32 * 1024).fill(97));
        else controller.close();
      },
    });
    expect((await t.post("/sign-in/email", body)).status).toBe(413);
  });

  it("rate limits by req.ip", async () => {
    const t = await start(false, { rateLimit: { max: 1 } });
    const get = async () => (await fetch(`${t.base}/api/auth/session`)).status;
    expect([await get(), await get()]).toEqual([200, 429]);
  });
});
