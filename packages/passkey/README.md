# @authkit-js/passkey

**Coming soon. This version is a placeholder with no code yet.** Passkeys for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in with passkeys, security keys and device biometrics, with no password.

## What it will do

- Passkeys and WebAuthn (#29)
- Hardware security keys, such as YubiKey (#30)
- Device biometrics: Face ID and fingerprint (#31)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { passkey } from "@authkit-js/passkey";

createAuth({
  /* ... */
  plugins: [passkey({ rpName: "My App" })],
});
```

## Builds on

- The plugin system, with a table for credentials
- The sign-in "challenge" step in core, to use a passkey as a second factor

## Until then

Nothing yet.

MIT
