# @authkit-js/admin

**Coming soon. This version is a placeholder with no code yet.** Admin and invitations for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Tools for admins: invitations, approval before access, and signing in as a user to help them.

## What it will do

- Invite-only and admin-created accounts (#53)
- Impersonation, where an admin signs in as a user (#54)
- Signup: invite link (signup flow)
- Signup: waitlist or approval (signup flow)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { admin } from "@authkit-js/admin";

createAuth({
  /* ... */
  plugins: [admin({ isAdmin: (user) => user.role === "admin" })],
});
```

## Builds on

- The `beforeUserCreate` hook in core, which can already reject sign-ups
- `auth.api.listSessions` and `revokeSession`, for managing a user's devices

## Until then

Use the `beforeUserCreate` hook in core to reject sign-ups that are not on your list.

MIT
