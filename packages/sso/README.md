# @authkit-js/sso

**Coming soon. This version is a placeholder with no code yet.** Enterprise single sign-on for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in through a company's identity provider, and automatic user provisioning.

## What it will do

- SAML SSO, such as Okta and Azure AD (#32)
- Enterprise OpenID Connect SSO (#33)
- LDAP and Active Directory (#34)
- SCIM user provisioning (#35)
- Single sign-on across your own apps (#46)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { sso } from "@authkit-js/sso";

createAuth({
  /* ... */
  plugins: [sso({ connections: [{ domain: "acme.com", saml: { metadataURL } }] })],
});
```

## Builds on

- The plugin system
- The `account` table, for the link between a user and their company identity

## Until then

Nothing yet.

MIT
