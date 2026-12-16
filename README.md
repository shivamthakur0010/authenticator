# Authenticator

Open-source authentication for JavaScript and TypeScript. You install a small core and add each login method as a plugin.

This release covers the core and email/password sign-in. It is at version 0, so APIs may still change.

| Package                                                     | What it does                                    |
| ----------------------------------------------------------- | ----------------------------------------------- |
| [`@yourscope/auth-core`](packages/core)                     | Sessions, JWTs, plugins and the request handler |
| [`@yourscope/auth-password`](packages/password)             | Email or username with a password               |
| [`@yourscope/auth-adapter-prisma`](packages/adapter-prisma) | Stores data with Prisma                         |
| [`@yourscope/auth-adapter-memory`](packages/adapter-memory) | Stores data in memory, for tests                |
| [`@yourscope/auth-express`](packages/express)               | Express 4 and 5                                 |

## Quick start

```sh
npm install @yourscope/auth-core @yourscope/auth-password @yourscope/auth-adapter-prisma @yourscope/auth-express
```

Copy the models from [`schema.prisma`](packages/adapter-prisma/schema.prisma) into your Prisma schema and migrate. Then:

```ts
import express from "express";
import { createAuth } from "@yourscope/auth-core";
import { password } from "@yourscope/auth-password";
import { prismaAdapter } from "@yourscope/auth-adapter-prisma";
import { requireAuth, toExpressHandler } from "@yourscope/auth-express";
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

The packages need Node.js 20.19 or later. The core uses only Web APIs.

## Guides

- [Security](docs/security.md): what is protected, and what you need to set up
- [Deploying an app](docs/deployment.md)
- [Testing](docs/testing.md)
- [Publishing to npm](docs/publishing.md)
- [Writing a plugin](docs/writing-a-plugin.md)
- [Writing a database adapter](docs/writing-an-adapter.md)

## Roadmap

| Module          | Login methods                                                    | Status  |
| --------------- | ---------------------------------------------------------------- | ------- |
| core, password  | Email, username, sessions, JWTs                                  | Done    |
| otp, magic-link | Email, SMS, WhatsApp and voice codes; email links                | Planned |
| oauth           | Google, Apple, GitHub, X, Microsoft, any OpenID Connect provider | Planned |
| passkey         | Passkeys, security keys, device biometrics                       | Planned |
| mfa             | Authenticator apps, backup codes, second factors                 | Planned |
| api-keys        | API keys, personal access tokens, client credentials             | Planned |
| device-approval | QR login, push approval, device codes                            | Planned |
| sso             | SAML, enterprise OpenID Connect, LDAP, SCIM                      | Planned |
| admin, guest    | Invites, impersonation, guest accounts                           | Planned |
| web3            | Sign-In with Ethereum and Solana                                 | Planned |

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
