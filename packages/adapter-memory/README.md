# @authkit-js/adapter-memory

Keeps [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data in memory, for tests and for trying things out. Everything is lost on restart, and servers do not share data, so do not use it in production.

```sh
npm install @authkit-js/core @authkit-js/password @authkit-js/adapter-memory
```

## Quick start

This signs a user up and reads their session. Save it as `index.mjs` and run `node index.mjs`:

```js
import { createAuth } from "@authkit-js/core";
import { memoryAdapter } from "@authkit-js/adapter-memory";
import { password } from "@authkit-js/password";

const auth = createAuth({
  secret: "a-test-secret-of-at-least-32-characters",
  baseURL: "http://localhost:3000",
  adapter: memoryAdapter(),
  session: { strategy: "jwt" },
  plugins: [password({ requireEmailVerification: false })],
});

const result = await auth.api.password.signUp({
  email: "ann@example.com",
  password: "correct horse battery",
});
if (result.status !== "complete") throw new Error(result.status);

const headers = new Headers({ authorization: `Bearer ${result.tokens.accessToken}` });
console.log(await auth.api.getSession(headers)); // { user: { email: "ann@example.com", ... }, session }
```

## In tests

Create a new adapter for each test, so that they do not share users:

```ts
beforeEach(() => {
  auth = createAuth({ ...config, adapter: memoryAdapter() });
});
```

## Do I need this package?

Since version 0.1.1, `@authkit-js/core` includes the same adapter, and this package only re-exports it. You can use either:

```ts
import { memoryAdapter } from "@authkit-js/core";
```

If you leave `adapter` out of `createAuth`, it uses this adapter and logs a warning. When `NODE_ENV` is `production`, it throws an error instead.

## Login modes

Sign-up and sign-in work with cookies, with tokens, or with both. Set `session` in `createAuth`:

```ts
createAuth({ /* ... */ session: { strategy: "session" } }); // default: a cookie, for websites
createAuth({ /* ... */ session: { strategy: "jwt" } }); // access and refresh tokens, for mobile apps and APIs
createAuth({ /* ... */ session: { strategy: "hybrid" } }); // a cookie, or tokens when the request sends `X-Auth-Mode: token`
```

See [Sessions](https://www.npmjs.com/package/@authkit-js/core#sessions) for the details.

MIT
