# @authkit-js/api-keys

**Coming soon. This version is a placeholder with no code yet.** API keys and machine tokens for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Credentials for scripts, servers and other machines rather than people.

## What it will do

- Opaque bearer tokens (#37)
- API keys (#38)
- Personal access tokens (#39)
- OAuth client credentials, machine to machine (#40)
- mTLS client certificates (#42)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { apiKeys } from "@authkit-js/api-keys";

createAuth({
  /* ... */
  plugins: [apiKeys({ prefix: "ak_" })],
});
```

## Builds on

- The plugin system, with a table for hashed keys
- The bearer-token handling in core

## Until then

JWT access tokens from core, with `session: { strategy: "jwt" }`.

MIT
