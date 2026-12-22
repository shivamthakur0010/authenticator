# @authkit-js/device-approval

**Coming soon. This version is a placeholder with no code yet.** Device approval for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in on one device, approved from another that is already signed in.

## What it will do

- Push approval: tap to approve on a signed-in device (#14)
- QR code login, scanned from a signed-in phone (#15)
- Device code flow, for TVs and command-line tools (#41)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { deviceApproval } from "@authkit-js/device-approval";

createAuth({
  /* ... */
  plugins: [deviceApproval({ qr: true, deviceCode: true })],
});
```

## Builds on

- The plugin system
- `ctx.tokens` in core, for short-lived codes
- Sessions from core, to know which devices are signed in

## Until then

Nothing yet.

MIT
