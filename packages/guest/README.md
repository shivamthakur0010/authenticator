# @authkit-js/guest

**Coming soon. This version is a placeholder with no code yet.** Guest accounts for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Let people use your app before signing up, and keep their data when they do.

## What it will do

- Anonymous or guest login that can be upgraded later (#52)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { guest } from "@authkit-js/guest";

createAuth({
  /* ... */
  plugins: [guest({ expiresIn: 30 * 86400 })],
});
```

## Builds on

- Sessions from core
- The `account` table, to attach a real login method later

## Until then

Nothing yet.

MIT
