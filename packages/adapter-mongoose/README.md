# @authkit-js/adapter-mongoose

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data in MongoDB through your [Mongoose](https://mongoosejs.com) connection, version 8 or 9. If you do not use Mongoose, install [`@authkit-js/adapter-mongodb`](https://www.npmjs.com/package/@authkit-js/adapter-mongodb) instead.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-mongoose mongoose
```

## Quick start

```ts
// auth.ts
import { createAuth } from "@authkit-js/core";
import { mongooseAdapter } from "@authkit-js/adapter-mongoose";
import { password } from "@authkit-js/password";
import mongoose from "mongoose";
import { sendEmail } from "./email.js"; // yours

await mongoose.connect(process.env.MONGODB_URL!);

export const auth = createAuth({
  secret: process.env.AUTH_SECRET!, // at least 32 characters
  baseURL: "https://example.com",
  adapter: mongooseAdapter(mongoose.connection),
  plugins: [password()],
  email: { sendEmail },
});
```

There is no migration to run, and no Mongoose schema to define. MongoDB creates the collections when they are first used.

You can create the adapter before the connection is open, as long as it is open by the first request. To use a separate connection:

```ts
const connection = mongoose.createConnection(process.env.MONGODB_URL!);
mongooseAdapter(connection);
```

## Collections

The data is stored next to your own models, in collections called `user`, `account`, `session` and `verificationToken`. Mongoose makes names plural, so a `User` model of yours uses `users` and does not clash. To use other names:

```ts
mongooseAdapter(mongoose.connection, {
  collections: { user: "auth_users", session: "auth_sessions" },
});
```

To refer to a user from your own models, store their string `id`, which is what `getSession` returns. It is not MongoDB's `_id`:

```ts
const Post = mongoose.model("Post", new mongoose.Schema({ title: String, authorId: String }));
```

Mongoose validation, hooks and plugins do not run on the library's collections. Use the [`beforeUserCreate` hook](https://www.npmjs.com/package/@authkit-js/core#hooks) to check or change new users.

## Indexes and transactions

These work as they do in [`@authkit-js/adapter-mongodb`](https://www.npmjs.com/package/@authkit-js/adapter-mongodb), which this package uses:

- **Indexes** are created before the first query, even if you turned off Mongoose's `autoIndex`. The database user must be allowed to create them.
- **Transactions** are used on a replica set or a sharded cluster, which includes MongoDB Atlas. On a standalone server, sign-up writes happen one after another.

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
await mongoose.connection.collection("session").deleteMany(expired);
await mongoose.connection.collection("verificationToken").deleteMany(expired);
```

MIT
