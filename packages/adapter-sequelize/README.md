# @authkit-js/adapter-sequelize

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with [Sequelize](https://sequelize.org) 6, on Postgres, MySQL or SQLite.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-sequelize sequelize
```

You also need the driver for your database: `pg`, `mysql2` or `sqlite3`.

## Quick start

```ts
import { createAuth } from "@authkit-js/core";
import { sequelizeAdapter } from "@authkit-js/adapter-sequelize";
import { password } from "@authkit-js/password";
import { Sequelize } from "sequelize";

const sequelize = new Sequelize(process.env.DATABASE_URL!);

export const auth = createAuth({
  /* ... */
  adapter: sequelizeAdapter(sequelize),
  plugins: [password()],
});

// Creates missing tables. Call it after createAuth, which defines the models.
await sequelize.sync();
```

## Creating the tables

`sync()` creates tables that do not exist, but never changes one that does. In production, write a migration instead, and add another when a new plugin needs more columns. `auth.schema` lists every table and column.

To define the models in a separate script:

```ts
import { defineAuthModels } from "@authkit-js/adapter-sequelize";

defineAuthModels(sequelize, auth.schema);
await sequelize.sync();
```

To use other table names, pass the same option to both:

```ts
const tables = { user: "users", session: "sessions" };
sequelizeAdapter(sequelize, { tables });
defineAuthModels(sequelize, auth.schema, { tables });
```

The models are named `authkit_user`, `authkit_session` and so on, so they do not clash with a `User` model of yours. If you already have a table called `user`, choose another name with `tables`.

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

## Notes

- **SQLite:** the adapter runs its queries one at a time, because SQLite allows one writer. With an in-memory database, your own queries on the same instance could join a transaction that the adapter has open.
- **MySQL:** keep Sequelize's default `timezone` of `+00:00`.

MIT
