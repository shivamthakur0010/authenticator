# @authkit-js/adapter-sql

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data in Postgres, MySQL or SQLite through the driver you already use. No ORM is needed.

| Database | Driver                                                                        |
| -------- | ----------------------------------------------------------------------------- |
| Postgres | [`pg`](https://www.npmjs.com/package/pg), or a compatible pool such as Neon's |
| MySQL    | [`mysql2`](https://www.npmjs.com/package/mysql2)                              |
| SQLite   | [`better-sqlite3`](https://www.npmjs.com/package/better-sqlite3)              |

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-sql pg   # or mysql2, or better-sqlite3
```

## Quick start

```ts
import pg from "pg";
import { createAuth } from "@authkit-js/core";
import { migrate, sqlAdapter } from "@authkit-js/adapter-sql";
import { password } from "@authkit-js/password";

const adapter = sqlAdapter({
  postgres: new pg.Pool({ connectionString: process.env.DATABASE_URL }),
});
export const auth = createAuth({ /* ... */ adapter, plugins: [password()] });

// Creates missing tables, indexes and plugin columns. Safe to run on every start.
await migrate(adapter);
```

For the other databases:

```ts
sqlAdapter({ mysql: mysql2.createPool({ uri: process.env.DATABASE_URL, timezone: "Z" }) });
sqlAdapter({ sqlite: new Database("auth.db") });
```

## Running the SQL yourself

If you'd rather review the tables or run them in your own migration tool, print the SQL:

```ts
import { schemaSQL } from "@authkit-js/adapter-sql";
console.log(schemaSQL(auth.schema, "postgres")); // or "mysql" or "sqlite"
```

The tables are called `user`, `account`, `session` and `verificationToken`. Rename them with `sqlAdapter(connection, { tables: { user: "users" } })`.

This package uses [`@authkit-js/adapter-kysely`](https://www.npmjs.com/package/@authkit-js/adapter-kysely) internally.

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

MIT
