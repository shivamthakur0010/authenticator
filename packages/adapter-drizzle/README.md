# @authkit-js/adapter-drizzle

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with [Drizzle ORM](https://orm.drizzle.team), on Postgres, MySQL or SQLite. It works on edge runtimes.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-drizzle drizzle-orm
```

## Quick start

```ts
// auth.ts
import { createAuth } from "@authkit-js/core";
import { drizzleAdapter } from "@authkit-js/adapter-drizzle";
import { password } from "@authkit-js/password";
import { db } from "./db.js"; // your Drizzle instance

export const auth = createAuth({ /* ... */ adapter: drizzleAdapter(db), plugins: [password()] });
```

The adapter detects Postgres, MySQL or SQLite from `db`.

## Creating the tables

`authTables` builds the Drizzle tables, including every plugin's columns. Export them from a file that `drizzle-kit` reads:

```ts
// db/auth-schema.ts
import { authTables } from "@authkit-js/adapter-drizzle";
import { auth } from "../auth.js";

export const { user, account, session, verificationToken } = authTables("pg", auth.schema);
// or "mysql" or "sqlite"
```

Add the file to `schema` in `drizzle.config.ts`, then run `npx drizzle-kit generate` and `npx drizzle-kit migrate` as usual. Run them again after adding a plugin.

To use other table names, pass the same option to both:

```ts
const tables = { user: "users", session: "sessions" };
authTables("pg", auth.schema, { tables });
drizzleAdapter(db, { tables });
```

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

## Notes

- **`better-sqlite3`:** this driver is synchronous, so Drizzle can't run the library's transactions with it. Sign-up writes happen one after another instead. Use `@libsql/client` if you need them to be atomic.
- **MySQL:** create the `mysql2` pool with `timezone: "Z"`.

MIT
