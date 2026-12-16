import { memoryAdapter } from "../../adapter-memory/src/index.js";
import { createAuth, definePlugin, defineRoute } from "../src/index.js";
import type { AnyAuthPlugin, AuthConfig, SessionConfig, TokenPair } from "../src/index.js";

export const ORIGIN = "http://localhost:3000";
export const SECRET = "test-secret-that-is-long-enough-123456";

/** A login method that trusts the id it is given. */
export const trust = definePlugin({
  id: "trust",
  routes: [
    defineRoute({
      method: "POST",
      path: "/trust",
      async handler({ request, ctx, clientIp }) {
        const user = (await ctx.adapter.getUserByEmail("a@example.com"))!;
        return ctx.signInResponse(
          await ctx.completeSignIn(user, { amr: ["trust"], method: "trust", request, clientIp }),
        );
      },
    }),
  ],
  init: (ctx) => ({
    ctx,
    signUp: (email: string) => ctx.createUser({ email }, { providerId: "trust" }),
  }),
});

export async function setup(
  session?: SessionConfig,
  extra: Partial<Omit<AuthConfig, "plugins">> & { plugins?: AnyAuthPlugin[] } = {},
) {
  const adapter = memoryAdapter();
  const { plugins = [], ...rest } = extra;
  const auth = createAuth({
    secret: SECRET,
    baseURL: ORIGIN,
    adapter,
    session,
    rateLimit: false,
    ...rest,
    plugins: [trust, ...plugins],
  });
  const api = auth.api as typeof auth.api & {
    trust: ReturnType<NonNullable<typeof trust.init>>;
  };
  const user = await api.trust.signUp("A@Example.com ");

  const call = (
    method: string,
    path: string,
    options: { body?: unknown; headers?: Record<string, string>; ip?: string } = {},
  ) =>
    auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          ...(options.body === undefined ? {} : { "content-type": "application/json" }),
          ...options.headers,
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      }),
      { clientIp: options.ip },
    );

  return {
    auth,
    api,
    adapter,
    user,
    call,
    async cookie() {
      const response = await call("POST", "/trust");
      return response.headers.get("set-cookie")!.split(";")[0]!;
    },
    async tokens(headers: Record<string, string> = {}): Promise<TokenPair> {
      return (await (await call("POST", "/trust", { headers })).json()).tokens;
    },
  };
}

export const code = async (response: Response) => (await response.json()).error?.code;
export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
