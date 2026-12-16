import { defineRoute, json } from "@yourscope/auth-core";
import type { AuthContext, RouteDef } from "@yourscope/auth-core";
import { z } from "zod";
import type { PasswordApi } from "./api.js";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
// The policy sets the real limit. This one only bounds the work of hashing.
const password = z.string().min(1).max(1024);
const token = z.string().min(1).max(256);
const username = z
  .string()
  .regex(/^[a-zA-Z0-9_.-]{3,32}$/, "Use 3 to 32 letters, digits, dots, dashes or underscores.");

export function passwordRoutes(getApi: (ctx: AuthContext) => PasswordApi): RouteDef[] {
  return [
    defineRoute({
      method: "POST",
      path: "/sign-up/email",
      rateLimit: { window: 60, max: 10 },
      body: z.object({
        email,
        password,
        username: username.optional(),
        name: z.string().trim().min(1).max(200).optional(),
      }),
      async handler({ body, ctx, request, clientIp }) {
        const result = await getApi(ctx).signUp({ ...body, request, clientIp });
        return result.status === "verification_required"
          ? json(result)
          : ctx.signInResponse(result);
      },
    }),
    defineRoute({
      method: "POST",
      path: "/sign-in/email",
      rateLimit: { window: 60, max: 10 },
      body: z
        .object({ email: email.optional(), username: z.string().max(64).optional(), password })
        .refine((body) => !!body.email !== !!body.username, "Give either email or username."),
      async handler({ body, ctx, request, clientIp }) {
        return ctx.signInResponse(await getApi(ctx).signIn({ ...body, request, clientIp }));
      },
    }),
    defineRoute({
      method: "POST",
      path: "/verify-email",
      rateLimit: { window: 60, max: 10 },
      body: z.object({ token }),
      handler: async ({ body, ctx }) => json(await getApi(ctx).verifyEmail(body)),
    }),
    defineRoute({
      method: "POST",
      path: "/send-verification-email",
      rateLimit: { window: 60, max: 5 },
      body: z.object({ email }),
      async handler({ body, ctx }) {
        await getApi(ctx).sendVerificationEmail(body);
        return json({ success: true });
      },
    }),
    defineRoute({
      method: "POST",
      path: "/forgot-password",
      rateLimit: { window: 60, max: 5 },
      body: z.object({ email }),
      async handler({ body, ctx }) {
        await getApi(ctx).forgotPassword(body);
        return json({ success: true });
      },
    }),
    defineRoute({
      method: "POST",
      path: "/reset-password",
      rateLimit: { window: 60, max: 10 },
      body: z.object({ token, newPassword: password }),
      async handler({ body, ctx }) {
        await getApi(ctx).resetPassword(body);
        return json({ success: true });
      },
    }),
    defineRoute({
      method: "POST",
      path: "/change-password",
      auth: true,
      rateLimit: { window: 60, max: 10 },
      body: z.object({ currentPassword: password, newPassword: password }),
      async handler({ body, ctx, session }) {
        await getApi(ctx).changePassword({
          ...body,
          userId: session.user.id,
          currentSessionId: session.session.id,
        });
        return json({ success: true });
      },
    }),
  ];
}
