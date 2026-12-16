import type { z, ZodType } from "zod";
import type { RateLimitRule } from "./types/config.js";
import type { AuthPlugin, RouteContext, RouteDef } from "./types/plugin.js";
import type { AuthSession } from "./types/session.js";

/** Defines a route whose handler knows the type of its body and session. */
export function defineRoute<
  S extends ZodType = ZodType<undefined>,
  A extends boolean = false,
>(route: {
  method: "GET" | "POST";
  path: string;
  body?: S;
  auth?: A;
  rateLimit?: RateLimitRule;
  handler(route: RouteContext<z.output<S>, A extends true ? AuthSession : null>): Promise<Response>;
}): RouteDef {
  return route as unknown as RouteDef;
}

/** Defines a plugin, inferring its id and server API. */
export function definePlugin<const Id extends string, Api extends object = object>(
  plugin: AuthPlugin<Id, Api>,
): AuthPlugin<Id, Api> {
  return plugin;
}
