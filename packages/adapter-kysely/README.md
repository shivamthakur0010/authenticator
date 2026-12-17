# @authkit-js/adapter-kysely

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with [Kysely](https://kysely.dev), on Postgres, MySQL or SQLite. That includes Kysely dialects for Cloudflare D1, Bun SQLite, Neon and PGlite.

```sh
npm install @authkit-js/core @authkit-js/adapter-kysely kysely
```

## Quick start

```ts
import { createAuth } from "@authkit-js/core";
import { kyselyAdapter, migrate } from "@authkit-js/adapter-kysely";
import { password } from "@authkit-js/password";
import { db } from "./db.js"; // your Kysely instance

const adapter = kyselyAdapter(db);
export const auth = createAuth({ /* ... */ adapter, plugins: [password()] });

// Creates missing tables, indexes and plugin columns. Safe to run on every start.
// Call it after createAuth, which tells the adapter about plugin columns.
await migrate(adapter);
```

## Tables

The tables are called `user`, `account`, `session` and `verificationToken`, with camelCase columns. To use other table names:

```ts
kyselyAdapter(db, { tables: { user: "users", session: "sessions" } });
```

If you manage migrations yourself, print the SQL and add it to your own migration:

```ts
import { schemaSQL } from "@authkit-js/adapter-kysely";
console.log(schemaSQL(auth.schema, "postgres")); // or "mysql" or "sqlite"
```

## Notes

- **SQLite:** dates are stored as ISO 8601 text.
- **MySQL:** create the `mysql2` pool with `timezone: "Z"`, so dates are read back in UTC.

MIT
