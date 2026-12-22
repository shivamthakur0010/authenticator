# Authenticator

Open-source authentication for JavaScript and TypeScript. You install a small core and add each login method as a plugin.

This release covers the core and email/password sign-in. It is at version 0, so APIs may still change.

| Package                                     | What it does                                    |
| ------------------------------------------- | ----------------------------------------------- |
| [`@authkit-js/core`](packages/core)         | Sessions, JWTs, plugins and the request handler |
| [`@authkit-js/password`](packages/password) | Email or username with a password               |
| [`@authkit-js/express`](packages/express)   | Express 4 and 5                                 |

## Choose your database

| Your database or ORM                       | Package                                                       |
| ------------------------------------------ | ------------------------------------------------------------- |
| Prisma                                     | [`@authkit-js/adapter-prisma`](packages/adapter-prisma)       |
| Drizzle, on Postgres, MySQL or SQLite      | [`@authkit-js/adapter-drizzle`](packages/adapter-drizzle)     |
| TypeORM, on Postgres, MySQL or SQLite      | [`@authkit-js/adapter-typeorm`](packages/adapter-typeorm)     |
| Sequelize, on Postgres, MySQL or SQLite    | [`@authkit-js/adapter-sequelize`](packages/adapter-sequelize) |
| Kysely, on Postgres, MySQL or SQLite       | [`@authkit-js/adapter-kysely`](packages/adapter-kysely)       |
| No ORM: `pg`, `mysql2` or `better-sqlite3` | [`@authkit-js/adapter-sql`](packages/adapter-sql)             |
| MongoDB, with the official driver          | [`@authkit-js/adapter-mongodb`](packages/adapter-mongodb)     |
| MongoDB, with Mongoose                     | [`@authkit-js/adapter-mongoose`](packages/adapter-mongoose)   |
| None, for tests and trying things out      | [`@authkit-js/adapter-memory`](packages/adapter-memory)       |

Every adapter supports the same features and passes the same tests. For anything else, [write your own](docs/writing-an-adapter.md).

## Quick start

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-prisma @authkit-js/express
```

Copy the models from [`schema.prisma`](packages/adapter-prisma/schema.prisma) into your Prisma schema and migrate. Then:

```ts
import express from "express";
import { createAuth } from "@authkit-js/core";
import { password } from "@authkit-js/password";
import { prismaAdapter } from "@authkit-js/adapter-prisma";
import { requireAuth, toExpressHandler } from "@authkit-js/express";
import { prisma } from "./prisma.js";
import { sendEmail } from "./email.js";

const auth = createAuth({
  secret: process.env.AUTH_SECRET!, // openssl rand -base64 32
  baseURL: "https://example.com",
  adapter: prismaAdapter(prisma),
  plugins: [password()],
  email: { sendEmail },
});

const app = express();
app.use("/api/auth", toExpressHandler(auth));
app.get("/me", requireAuth(auth), (req, res) => res.json(req.user));
```

For a working app, see [`examples/express-prisma`](examples/express-prisma).

## Choose how users stay signed in

Sign-up and sign-in work the same way in each mode, with every adapter. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // both, from one server
```

In hybrid mode, sign-in sets a cookie unless the request sends `X-Auth-Mode: token`, which returns tokens instead:

```ts
await fetch("/api/auth/sign-in/email", {
  method: "POST",
  headers: { "content-type": "application/json", "x-auth-mode": "token" },
  body: JSON.stringify({ email, password }),
});
// { user, session, tokens: { accessToken, refreshToken, tokenType, expiresIn } }
```

See [Sessions](packages/core/README.md#sessions) for lifetimes and signing keys.

The packages need Node.js 20.19 or later. The core uses only Web APIs.

## Guides

- [Security](docs/security.md): what is protected, and what you need to set up
- [Deploying an app](docs/deployment.md)
- [Testing](docs/testing.md)
- [Publishing to npm](docs/publishing.md)
- [Writing a plugin](docs/writing-a-plugin.md)
- [Writing a database adapter](docs/writing-an-adapter.md)

## Roadmap

| Module                                               | Covers                                                                                        | Status      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------- |
| [core](packages/core), [password](packages/password) | Email, username, cookie sessions, JWTs, self signup, email verification                       | Done        |
| [otp](packages/otp)                                  | Email, SMS, WhatsApp and voice codes; phone sign-in                                           | Coming soon |
| [magic-link](packages/magic-link)                    | Links by email                                                                                | Coming soon |
| [oauth](packages/oauth)                              | Google, Apple, GitHub, X, Microsoft and 20 more; any OpenID Connect provider; account linking | Coming soon |
| [passkey](packages/passkey)                          | Passkeys, security keys, device biometrics                                                    | Coming soon |
| [mfa](packages/mfa)                                  | Authenticator apps, backup codes, second factors                                              | Coming soon |
| [sso](packages/sso)                                  | SAML, enterprise OpenID Connect, LDAP, SCIM                                                   | Coming soon |
| [api-keys](packages/api-keys)                        | API keys, personal access tokens, client credentials, mTLS                                    | Coming soon |
| [device-approval](packages/device-approval)          | QR login, push approval, device codes                                                         | Coming soon |
| [admin](packages/admin)                              | Invites, waitlists, impersonation                                                             | Coming soon |
| [guest](packages/guest)                              | Guest accounts that can be upgraded                                                           | Coming soon |
| [web3](packages/web3)                                | Sign-In with Ethereum and Solana                                                              | Coming soon |
| [national-id](packages/national-id)                  | Aadhaar and DigiLocker, BankID                                                                | Coming soon |

Every planned module has a folder with a README, and is on npm as a placeholder with no code yet. The [roadmap](docs/roadmap.md) lists all 55 login types and every signup flow, and where each one lives.

## Development

You need Node.js 22.18 or later and pnpm (`corepack enable`).

```sh
pnpm install
pnpm build
pnpm test
pnpm lint
```

See [Testing](docs/testing.md) for more, and [Publishing to npm](docs/publishing.md) to make a release.

## License

[MIT](LICENSE)
