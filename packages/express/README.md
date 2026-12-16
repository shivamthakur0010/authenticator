# @yourscope/auth-express

Connects [`@yourscope/auth-core`](https://www.npmjs.com/package/@yourscope/auth-core) to Express 4 or 5.

```sh
npm install @yourscope/auth-core @yourscope/auth-express
npm install --save-dev @types/express # for TypeScript
```

## Quick start

```ts
import express from "express";
import { optionalAuth, requireAuth, toExpressHandler } from "@yourscope/auth-express";
import { auth } from "./auth.js";

const app = express();
app.set("trust proxy", 1); // only when behind one proxy

app.use("/api/auth", toExpressHandler(auth));

app.get("/me", requireAuth(auth), (req, res) => res.json(req.user)); // 401 if signed out
app.get("/", optionalAuth(auth), (req, res) => res.send(req.user ? "Hello" : "Sign in"));
```

It works with or without `express.json()` before it. Use `app.use`, because `app.all("/api/auth/*")` is an error in Express 5.

## Notes

- Both middlewares set `req.user` and `req.session`, so they conflict with `express-session` and Passport on the same routes.
- `requireAuth` does not check the request's origin. The default `SameSite=Lax` cookie stops cross-site POSTs. If you set `sameSite: "none"`, add CSRF protection to your own routes.

MIT
