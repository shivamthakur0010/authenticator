# @authkit-js/adapter-test

Test suites that check a database adapter for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) works correctly. Every adapter in this project uses them, and you can use them for your own.

```sh
npm install --save-dev @authkit-js/adapter-test vitest
```

## Quick start

Create the tables first. They must include the password plugin's columns, with usernames on. `resolveSchema(integrationPlugins())` from `@authkit-js/core` lists them.

```ts
// my-adapter.test.ts
import { adapterContract, adapterIntegration } from "@authkit-js/adapter-test";
import { myAdapter } from "./my-adapter.js";

adapterContract(() => myAdapter(db)); // each method, including the atomic ones
adapterIntegration(() => myAdapter(db)); // sign-up and sign-in in every mode, lockout and reset
```

`adapterIntegration` signs up and signs in over HTTP in the `session`, `jwt` and `hybrid` modes, by email and by username, with and without email verification.

If your database has no transactions, pass `{ skipTransactions: true }` to `adapterContract`.

MIT
