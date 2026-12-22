# @authkit-js/password

Email (or username) and password sign-in for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

```sh
npm install @authkit-js/core @authkit-js/password
```

## Quick start

```ts
import { createAuth } from "@authkit-js/core";
import { password } from "@authkit-js/password";

const auth = createAuth({
  secret: process.env.AUTH_SECRET!,
  baseURL: "https://example.com",
  adapter,
  email: { sendEmail },
  plugins: [password({ username: true, policy: { minLength: 10 } })],
});
```

## Routes

| Route                           | Body                                                |
| ------------------------------- | --------------------------------------------------- |
| `POST /sign-up/email`           | `email`, `password`, optional `name` and `username` |
| `POST /sign-in/email`           | `email` or `username`, and `password`               |
| `POST /verify-email`            | `token`                                             |
| `POST /send-verification-email` | `email`                                             |
| `POST /forgot-password`         | `email`                                             |
| `POST /reset-password`          | `token`, `newPassword`                              |
| `POST /change-password`         | `currentPassword`, `newPassword`; needs a session   |

The same actions are available on the server as `auth.api.password.signUp(...)` and so on.

Emails link to `/verify-email` and `/reset-password` on your site. Those pages are yours to build: read `token` from the URL and post it to the matching route **when the user presses a button**, because email scanners open links. Use `verifyEmailURL` and `resetPasswordURL` to link elsewhere.

## Options

| Option                     | Default                |                                                                        |
| -------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| `requireEmailVerification` | `true`                 | When false, sign-up signs the user in and reveals registered addresses |
| `username`                 | `false`                | Allow usernames                                                        |
| `policy`                   | 8 to 128 characters    | Also `requireNumber`, `requireSymbol` and a custom `validate`          |
| `lockout`                  | 5 attempts, 15 minutes | `{ maxAttempts, duration, onLockout }` or `false`                      |
| `verifyEmailTTL`           | 24 hours               | Seconds                                                                |
| `resetPasswordTTL`         | 1 hour                 | Seconds                                                                |
| `emails`                   | Plain English          | Your own templates                                                     |
| `hasher`                   | `argon2Hasher()`       | See below                                                              |
| `legacyHashers`            | none                   | Older hashes to accept                                                 |

Each address gets at most five emails an hour, unless `rateLimit` is off.

## Hashing

argon2id uses a native module. Where that cannot load, such as on edge runtimes, use bcrypt. It is slow in pure JavaScript, so check your platform's CPU limits.

```ts
password({ hasher: bcryptHasher() });
```

To move existing users from bcrypt, accept both. Each hash is upgraded when its owner signs in:

```ts
password({ legacyHashers: [bcryptHasher()] });
```

## Coming soon

These will be options of this plugin. See the [roadmap](https://github.com/shivamthakur0010/authenticator/blob/main/docs/roadmap.md) for everything else that is planned.

- PIN or passcode, common in mobile and banking apps (#4)
- Security questions, mostly for account recovery (#5)
- Pattern or graphical password, on mobile (#6)

Phone number and password (#3) will come with [`@authkit-js/otp`](https://github.com/shivamthakur0010/authenticator/tree/main/packages/otp), which verifies phone numbers.

MIT
