# @authkit-js/adapter-prisma

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with [Prisma](https://www.prisma.io) 6 or 7.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-prisma @prisma/client
npm install --save-dev prisma
```

## Quick start

1. Copy the models from [`schema.prisma`](https://github.com/shivamthakur0010/authenticator/blob/main/packages/adapter-prisma/schema.prisma) into your own schema. After installing, the file is at `node_modules/@authkit-js/adapter-prisma/schema.prisma`.

2. Create the tables and the client:

   ```sh
   npx prisma migrate dev
   npx prisma generate
   ```

3. Create your Prisma client. Prisma 7 needs a driver adapter for your database, such as `@prisma/adapter-better-sqlite3` for SQLite or `@prisma/adapter-pg` for Postgres:

   ```ts
   // prisma.ts
   import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
   import { PrismaClient } from "./generated/prisma/client.js"; // the `output` of your generator

   export const prisma = new PrismaClient({
     adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }),
   });
   ```

4. Pass it to the library:

   ```ts
   // auth.ts
   import { createAuth } from "@authkit-js/core";
   import { prismaAdapter } from "@authkit-js/adapter-prisma";
   import { password } from "@authkit-js/password";
   import { sendEmail } from "./email.js"; // yours
   import { prisma } from "./prisma.js";

   export const auth = createAuth({
     secret: process.env.AUTH_SECRET!, // at least 32 characters
     baseURL: "https://example.com",
     adapter: prismaAdapter(prisma),
     plugins: [password()],
     email: { sendEmail },
   });
   ```

## Changing the models

You can add your own columns to `User`. They are never sent to clients. Make them optional or give them a default, because the library does not fill them in at sign-up.

If you rename a model, say which client property to use:

```ts
prismaAdapter(prisma, { models: { user: "authUser" } }); // for `model AuthUser`
```

To rename only the table, use Prisma's `@@map`. The adapter needs no change.

## Databases

The adapter is tested with Prisma 7 on SQLite. It uses only standard Prisma queries, so other SQL databases should work too, but they are not tested yet.

MongoDB is not supported, because these models do not have the `_id` field that Prisma needs there. Use [`@authkit-js/adapter-mongodb`](https://www.npmjs.com/package/@authkit-js/adapter-mongodb).

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

## Cleaning up

Expired sessions and tokens stop working at once, but stay in the database. Delete them daily:

```ts
const expired = { where: { expiresAt: { lt: new Date() } } };
await prisma.session.deleteMany(expired);
await prisma.verificationToken.deleteMany(expired);
```

MIT
