# @authkit-js/mfa

**Coming soon. This version is a placeholder with no code yet.** Multi-factor authentication for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

A second step after the password, such as a code from an authenticator app.

## What it will do

- TOTP authenticator apps (#47)
- A code by text message or email (#48)
- Backup codes (#49)
- Push approval or a passkey as a second factor (#50)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { mfa } from "@authkit-js/mfa";
import { password } from "@authkit-js/password";

createAuth({
  /* ... */
  plugins: [password(), mfa({ totp: true, backupCodes: true })],
});
```

## Builds on

- The sign-in "challenge" step in core, which pauses a sign-in until the second factor is given
- The `amr` field on sessions, which records how the user signed in

## Until then

Nothing yet.

MIT
