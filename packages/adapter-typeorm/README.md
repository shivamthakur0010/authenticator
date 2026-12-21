# @authkit-js/adapter-typeorm

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with [TypeORM](https://typeorm.io) 1.x, on Postgres, MySQL or SQLite.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-typeorm typeorm
```

## Quick start

Add the library's entities to your `DataSource`:

```ts
// data-source.ts
import { authEntities } from "@authkit-js/adapter-typeorm";
import { resolveSchema } from "@authkit-js/core";
import { password } from "@authkit-js/password";
import { DataSource } from "typeorm";

export const plugins = [password()];

export const dataSource = new DataSource({
  type: "postgres",
  url: process.env.DATABASE_URL,
  entities: [/* yours */ ...authEntities("postgres", resolveSchema(plugins))],
  migrations: ["migrations/*.js"],
});
```

Then pass the `DataSource` to the adapter:

```ts
// auth.ts
import { createAuth } from "@authkit-js/core";
import { typeormAdapter } from "@authkit-js/adapter-typeorm";
import { dataSource, plugins } from "./data-source.js";

await dataSource.initialize();
export const auth = createAuth({ /* ... */ adapter: typeormAdapter(dataSource), plugins });
```

## Creating the tables

Use TypeORM's `migration:generate` and `migration:run` as usual. Run them again after adding a plugin. For local development, `synchronize: true` also works.

To use other table names, pass them to `authEntities`:

```ts
authEntities("postgres", resolveSchema(plugins), { tables: { user: "users" } });
```

The entities are named `authkit_user`, `authkit_session` and so on, so they do not clash with a `User` entity of yours. If you already have a table called `user`, choose another name with `tables`.

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

## Notes

- **MySQL:** pass `"mysql"` to `authEntities`, and set `timezone: "Z"` on the `DataSource`.
- **SQLite:** pass `"sqlite"` and use the `better-sqlite3` driver. TypeORM shares one connection, so the adapter runs its queries one at a time. Your own queries on the same `DataSource` are not part of that queue, and could join a transaction that the adapter has open. Give the adapter its own `DataSource` to avoid that.

MIT
