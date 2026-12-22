# @authkit-js/national-id

**Coming soon. This version is a placeholder with no code yet.** National digital ID for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in and identity checks with government-backed digital IDs.

## What it will do

- Aadhaar and DigiLocker, India (#55)
- BankID, Nordic countries (#55)
- Other national IDs (#55)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { nationalId } from "@authkit-js/national-id";

createAuth({
  /* ... */
  plugins: [nationalId({ digilocker: { clientId, clientSecret } })],
});
```

## Builds on

- The `oauth` module, because most national IDs use OpenID Connect
- The `account` table

## Until then

Nothing yet.

MIT
