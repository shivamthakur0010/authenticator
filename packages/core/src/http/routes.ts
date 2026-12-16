import { z } from "zod";
import { defineRoute } from "../define.js";
import { toPublicSession } from "../session/manager.js";
import type { SessionManager } from "../session/manager.js";
import type { CoreApi } from "../types/auth.js";
import type { ResolvedConfig } from "../types/config.js";
import type { RouteDef } from "../types/plugin.js";
import { json } from "./handler.js";

/** The routes that exist without any plugin. */
export function coreRoutes(
  config: ResolvedConfig,
  sessions: SessionManager,
  signOut: (headers: Headers, refreshToken?: string) => ReturnType<CoreApi["signOut"]>,
): RouteDef[] {
  const routes: RouteDef[] = [
    defineRoute({
      method: "GET",
      path: "/session",
      async handler({ request, ctx }) {
        const active = await sessions.resolve(request.headers);
        if (!active) return json({ user: null, session: null });
        const renewed = await sessions.renew(request.headers, active.session);
        return json(
          {
            user: ctx.publicUser(active.user),
            session: toPublicSession(renewed?.session ?? active.session),
          },
          { headers: renewed?.headers },
        );
      },
    }),
    defineRoute({
      method: "POST",
      path: "/sign-out",
      body: z.object({ refreshToken: z.string().max(512).optional() }),
      async handler({ request, body }) {
        const { headers } = await signOut(request.headers, body.refreshToken);
        return json({ success: true }, { headers });
      },
    }),
  ];

  const { accessTokens } = sessions;
  if (accessTokens) {
    routes.push(
      defineRoute({
        method: "POST",
        path: "/refresh",
        body: z.object({ refreshToken: z.string().min(1).max(512) }),
        rateLimit: { window: 60, max: 30 },
        handler: async ({ body }) => json({ tokens: await sessions.refresh(body.refreshToken) }),
      }),
    );
    const jwt = config.session.strategy === "hybrid" ? config.session.jwt : config.session;
    if (jwt && "algorithm" in jwt && jwt.algorithm === "RS256") {
      routes.push(
        defineRoute({
          method: "GET",
          path: "/jwks",
          handler: async () =>
            json(await accessTokens.jwks(), {
              headers: new Headers({ "cache-control": "public, max-age=300" }),
            }),
        }),
      );
    }
  }
  return routes;
}
