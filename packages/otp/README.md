# @authkit-js/otp

**Coming soon. This version is a placeholder with no code yet.** One-time codes for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in and verification with one-time codes sent by email, text message, WhatsApp or a phone call, and phone-number sign-in.

## What it will do

- Email OTP (#8)
- SMS OTP (#9)
- WhatsApp OTP, popular in India (#10)
- Voice call OTP (#11)
- Flash call or missed-call verification (#12)
- Silent network auth, where the mobile carrier verifies the SIM (#13)
- Phone number and password (#3)
- Signup: verify the phone number first (signup flow)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { otp } from "@authkit-js/otp";

createAuth({
  /* ... */
  plugins: [otp({ email: true, sms: { send: async ({ to, code }) => {} } })],
});
```

## Builds on

- The plugin system, for its routes and code table
- `ctx.tokens` in core, for hashed single-use codes with attempt limits
- Rate limits per address and per phone number

## Until then

Email and password sign-in from [`@authkit-js/password`](https://www.npmjs.com/package/@authkit-js/password).

MIT
