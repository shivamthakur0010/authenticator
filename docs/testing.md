# Testing

## Set up

You need Node.js 22.18 or later and pnpm.

```sh
corepack enable
pnpm install
```

## Run every check

CI runs the same commands on each pull request.

```sh
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

If `pnpm lint` reports formatting, run `pnpm format`. Turborepo skips tests whose inputs have not changed; use `pnpm test --force` to run them all.

## Run part of the tests

```sh
pnpm --filter @yourscope/auth-core test                 # one package
pnpm --filter @yourscope/auth-core test refresh         # files with "refresh" in their path
pnpm --filter @yourscope/auth-core test -t "rotates"    # tests with "rotates" in their name
pnpm --filter @yourscope/auth-core exec vitest          # watch mode
```

## What the tests cover

| Package          | Covers                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `core`           | All session strategies, token expiry, refresh rotation and reuse, CSRF, rate limits, hooks, plugins |
| `password`       | Every password route, email verification, reset, lockout, hashing                                   |
| `adapter-memory` | The contract that every database adapter must meet                                                  |
| `adapter-prisma` | The same contract, on a temporary SQLite database                                                   |
| `express`        | Real HTTP requests on Express 4 and 5                                                               |

Tests use the packages' source, so you do not need to build first.

## Try it by hand

Start the demo app:

```sh
pnpm build
cd examples/express-prisma
cp .env.example .env    # set AUTH_SECRET, using: openssl rand -base64 32
pnpm run setup
pnpm dev
```

Open http://localhost:3000 and check that you can:

1. Sign up. The response is `verification_required`.
2. Open the link printed in the terminal, and press **Verify**.
3. Sign in, change the password and sign out.
4. Ask for a reset link, open it from the terminal and set a new password.
5. Sign in with the new password.

To test the token flow from a second terminal:

```sh
curl -X POST http://localhost:3000/api/auth/sign-in/email \
  -H "content-type: application/json" -H "x-auth-mode: token" \
  -d '{"email":"you@example.com","password":"your password"}'

curl http://localhost:3000/api/me -H "authorization: Bearer <accessToken>"
```

To start again with an empty database, stop the server, delete `dev.db` and run `pnpm run setup`.
