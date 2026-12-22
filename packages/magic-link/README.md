# @authkit-js/magic-link

**Coming soon. This version is a placeholder with no code yet.** Magic links for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in with a link sent by email. No password needed.

## What it will do

- Magic link sent by email (#7)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { magicLink } from "@authkit-js/magic-link";

createAuth({
  /* ... */
  plugins: [magicLink({ expiresIn: 600 })],
});
```

## Builds on

- The plugin system
- `ctx.tokens` in core, for single-use tokens
- The `email.sendEmail` setting that the password plugin already uses

## Until then

Email and password sign-in from [`@authkit-js/password`](https://www.npmjs.com/package/@authkit-js/password).

MIT
