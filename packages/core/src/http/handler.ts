import { AuthError, isAuthError } from "../errors.js";
import { toPublicSession } from "../session/manager.js";
import type { SessionManager } from "../session/manager.js";
import type { HandlerOptions } from "../types/auth.js";
import type { AuthContext, RouteDef } from "../types/plugin.js";
import { assertTrustedOrigin } from "./csrf.js";

const MAX_BODY_BYTES = 100 * 1024;

/** A JSON response that is never cached. */
export function json(data: unknown, init: { status?: number; headers?: Headers } = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json");
  if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers });
}

/** Reads the body, giving up as soon as it passes the limit. */
async function readText(request: Request): Promise<string> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    throw new AuthError("PAYLOAD_TOO_LARGE");
  }
  const reader = (request.body as ReadableStream<Uint8Array> | null)?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new AuthError("PAYLOAD_TOO_LARGE");
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function readBody(request: Request, route: RouteDef): Promise<unknown> {
  if (!route.body) return undefined;
  const text = await readText(request);
  let data: unknown = {};
  if (text) {
    if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) {
      throw new AuthError("UNSUPPORTED_MEDIA_TYPE");
    }
    try {
      data = JSON.parse(text);
    } catch {
      throw new AuthError("BAD_REQUEST", "The body is not valid JSON.");
    }
  }
  const result = route.body.safeParse(data);
  if (!result.success) {
    const fields = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw new AuthError("VALIDATION_ERROR", undefined, { fields });
  }
  return result.data;
}

export function createHandler(ctx: AuthContext, sessions: SessionManager, routes: RouteDef[]) {
  const { config } = ctx;
  const table = new Map<string, Map<string, RouteDef>>();
  for (const route of routes) {
    const methods = table.get(route.path) ?? new Map<string, RouteDef>();
    if (methods.has(route.method)) {
      throw new AuthError("CONFIG_ERROR", `Two plugins define ${route.method} ${route.path}.`);
    }
    table.set(route.path, methods.set(route.method, route));
  }

  async function dispatch(request: Request, options: HandlerOptions): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith(`${config.basePath}/`)) throw new AuthError("NOT_FOUND");
    const path = pathname.slice(config.basePath.length).replace(/\/+$/, "");
    const methods = table.get(path);
    if (!methods) throw new AuthError("NOT_FOUND");
    const route = methods.get(request.method);
    if (!route) throw new AuthError("METHOD_NOT_ALLOWED");

    const clientIp = config.getClientIp(request) ?? options.clientIp ?? null;
    if (clientIp && config.rateLimit) {
      const rule = route.rateLimit ?? config.rateLimit;
      if (!(await ctx.checkRateLimit(`ip:${clientIp}:${path}`, rule))) {
        throw new AuthError("RATE_LIMITED");
      }
    }

    assertTrustedOrigin(config, request);
    const active = route.auth ? await sessions.resolve(request.headers) : null;
    if (route.auth && !active) throw new AuthError("UNAUTHORIZED");
    const body = await readBody(request, route);

    return route.handler({
      request,
      body,
      clientIp,
      ctx,
      session: active && {
        user: ctx.publicUser(active.user),
        session: toPublicSession(active.session),
      },
    });
  }

  return async (request: Request, options: HandlerOptions = {}): Promise<Response> => {
    try {
      return await dispatch(request, options);
    } catch (error) {
      if (isAuthError(error) && error.status !== 500) {
        return json(error.toJSON(), { status: error.status });
      }
      config.onError(error);
      return json(new AuthError("INTERNAL_ERROR").toJSON(), { status: 500 });
    }
  };
}
