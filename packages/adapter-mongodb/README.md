# @authkit-js/adapter-mongodb

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data in MongoDB with the [official driver](https://www.npmjs.com/package/mongodb), version 6 or 7. If you use Mongoose, install [`@authkit-js/adapter-mongoose`](https://www.npmjs.com/package/@authkit-js/adapter-mongoose) instead.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-mongodb mongodb
```

## Quick start

```ts
// auth.ts
import { createAuth } from "@authkit-js/core";
import { mongodbAdapter } from "@authkit-js/adapter-mongodb";
import { password } from "@authkit-js/password";
import { MongoClient } from "mongodb";
import { sendEmail } from "./email.js"; // yours

const client = new MongoClient(process.env.MONGODB_URL!);

export const auth = createAuth({
  secret: process.env.AUTH_SECRET!, // at least 32 characters
  baseURL: "https://example.com",
  adapter: mongodbAdapter(client.db("my-app"), { client }),
  plugins: [password()],
  email: { sendEmail },
});
```

There is no migration to run. MongoDB creates the collections when they are first used.

## Options

| Option        | Default         |                                                              |
| ------------- | --------------- | ------------------------------------------------------------ |
| `client`      | none            | Your `MongoClient`. Turns on transactions, so always pass it |
| `collections` | the model names | Your collection names, for example `{ user: "users" }`       |

## Collections and indexes

The collections are called `user`, `account`, `session` and `verificationToken`. To use other names:

```ts
mongodbAdapter(db, { client, collections: { user: "auth_users", session: "auth_sessions" } });
```

The adapter creates its indexes before its first query, including those that plugins need. The unique ones stop two people from registering the same email address or username, so:

- The database user must be allowed to create indexes. The built-in `readWrite` role is enough.
- If you use a collection that already has data, remove duplicates first. Otherwise creating the index fails, and so do requests.

Every document has a string `id` as well as MongoDB's own `_id`. Use `id` to refer to a user from your own collections, because it is what `getSession` returns.

## Transactions

Sign-up writes a user and an account. They are saved together, or not at all, when both of these are true:

- You pass `client`.
- The server is a replica set or a sharded cluster. MongoDB Atlas always is.

On a standalone server, which is common in local development, the writes happen one after another.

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
const expired = { expiresAt: { $lt: new Date() } };
await db.collection("session").deleteMany(expired);
await db.collection("verificationToken").deleteMany(expired);
```

MIT
