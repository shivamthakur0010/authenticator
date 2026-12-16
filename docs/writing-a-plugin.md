# Writing a plugin

A plugin can add routes, database columns, hooks and server functions. The [password plugin](../packages/password/src/index.ts) uses only this public API.

```ts
import { AuthError, definePlugin, defineRoute } from "@yourscope/auth-core";
import { z } from "zod";

export const pin = definePlugin({
  id: "pin",
  schema: {
    extend: { account: { pinHash: { type: "string", private: true } } },
  },
  routes: [
    defineRoute({
      method: "POST",
      path: "/sign-in/pin",
      body: z.object({ email: z.email(), pin: z.string() }),
      rateLimit: { window: 60, max: 5 },
      async handler({ body, ctx, request, clientIp }) {
        const user = await ctx.adapter.getUserByEmail(body.email);
        if (!user || !(await checkPin(ctx, user, body.pin))) {
          throw new AuthError("INVALID_CREDENTIALS");
        }
        const result = await ctx.completeSignIn(user, {
          amr: ["pin"],
          method: "pin",
          request,
          clientIp,
        });
        return ctx.signInResponse(result);
      },
    }),
  ],
  init: (ctx) => ({
    // Available as auth.api.pin.remove(userId)
    async remove(userId: string) {
      const account = await ctx.adapter.getAccount("pin", userId);
      if (account) await ctx.adapter.unlinkAccount(account.id);
    },
  }),
});
```

## Rules

- **Start sessions only with `ctx.completeSignIn`.** It runs the hooks and lets an MFA plugin interrupt.
- **Declare every user column in `schema`.** Undeclared columns are left out of responses. Mark sensitive ones `private`.
- **Create users with `ctx.createUser`**, so that hooks run and the user and account are saved together.
- **Use `ctx.tokens`** for links: it handles hashing, expiry and single use.
- **Throw `AuthError`** for expected failures. Anything else becomes a plain 500 and goes to `onError`.

`schema` does not change the database. Tell your users which columns to add.

## Pausing a sign-in

Return a challenge from `beforeSessionCreate` to ask for another step. The client receives `{ status: "challenge", challenge }` and no session. Once the user passes, your own route calls `completeSignIn` with the extra method in `amr`, and your hook lets it through.
