# @authkit-js/core

Sessions, JWTs, plugins and a request handler for any JavaScript runtime. Add a login method such as [`@authkit-js/password`](https://www.npmjs.com/package/@authkit-js/password).

```sh
npm install @authkit-js/core
```

## Quick start

```ts
import { createAuth } from "@authkit-js/core";
import { password } from "@authkit-js/password";

export const auth = createAuth({
  secret: process.env.AUTH_SECRET!, // at least 32 characters
  baseURL: "https://example.com",
  adapter, // for example prismaAdapter(prisma)
  plugins: [password()],
  email: { sendEmail: async ({ to, subject, html, text }) => {} },
});

// Any framework that uses Request and Response:
export default { fetch: (request: Request) => auth.handler(request) };
```

## Sessions

| `session.strategy`    | Signed-in state                                                             | Good for             |
| --------------------- | --------------------------------------------------------------------------- | -------------------- |
| `"session"` (default) | A cookie, checked against the database                                      | Websites             |
| `"jwt"`               | A 15-minute access token and a rotating refresh token, in the JSON response | Mobile apps and APIs |
| `"hybrid"`            | A cookie, or tokens if the sign-in request sends `X-Auth-Mode: token`       | Both                 |

Tokens use HS256 by default. For RS256, with public keys at `GET /jwks`:

```ts
session: {
  strategy: "jwt",
  algorithm: "RS256",
  keys: [{ kid: "2026-01", privateKey, publicKey }], // PKCS#8 and SPKI PEM
}
```

To rotate keys, put the new pair first and keep the old one until its tokens expire.

Cookie sessions last 7 days. `GET /session` extends them at most once a day, so call it from your web app.

## Routes

All are under `/api/auth`, which you can change with `basePath`.

| Route            | Notes                                         |
| ---------------- | --------------------------------------------- |
| `GET /session`   | `user` and `session` are null when signed out |
| `POST /sign-out` | Accepts an optional `refreshToken`            |
| `POST /refresh`  | `{ refreshToken }`; `jwt` and `hybrid` only   |
| `GET /jwks`      | RS256 only                                    |

Errors look like `{ "error": { "code": "UNAUTHORIZED", "message": "..." } }`.

## Server API

```ts
await auth.api.getSession(request); // { user, session } or null
await auth.api.signOut(request); // { headers } that clear the cookie
await auth.api.listSessions(userId);
await auth.api.revokeSession(sessionId);
await auth.api.revokeAllSessions(userId);
await auth.api.verifyAccessToken(token); // signature only, no database
```

## Hooks

`beforeUserCreate` can change or reject a new user. `onSignUp`, `onSignIn`, `onSignOut` and `onSessionCreate` run afterwards, and their errors go to `onError` without failing the request.

```ts
hooks: {
  beforeUserCreate(user) {
    if (!user.email?.endsWith("@example.com")) throw new AuthError("FORBIDDEN");
  },
}
```

## Coming soon

See the [roadmap](https://github.com/shivamthakur0010/authenticator/blob/main/docs/roadmap.md) for every planned login method.

- **Remember me** (#45): a choice at sign-in between a short session and a long one. Today, cookie sessions last 7 days and extend while in use.
- **Fully stateless JWTs** (#44): an option for `getSession` to trust the access token without reading the database. Today, `verifyAccessToken` already does this, and `getSession` checks the database so that a revoked session stops working at once.
- **Progressive profiling** (signup flow): asking for more profile details after sign-up, rather than all at once.

Read the [security guide](https://github.com/shivamthakur0010/authenticator/blob/main/docs/security.md) before going to production.

MIT
