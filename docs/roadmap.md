# Roadmap

Every login type and signup flow the library aims to support, and where each one lives. **Done** means it is published and tested on every database adapter. The other modules have a folder with a README. Those with their own package are on npm as placeholders, at version 0.0.1 with no code yet.

## Login types

### A. Something you know

| #   | Type                          | Status | Module                                                 |
| --- | ----------------------------- | ------ | ------------------------------------------------------ |
| 1   | Email and password            | Done   | [password](../packages/password/README.md)             |
| 2   | Username and password         | Done   | [password](../packages/password/README.md)             |
| 3   | Phone and password            | Soon   | [otp](../packages/otp/README.md)                       |
| 4   | PIN or passcode               | Soon   | [password](../packages/password/README.md#coming-soon) |
| 5   | Security questions            | Soon   | [password](../packages/password/README.md#coming-soon) |
| 6   | Pattern or graphical password | Soon   | [password](../packages/password/README.md#coming-soon) |

### B. Passwordless

| #   | Type                                   | Status | Module                                                   |
| --- | -------------------------------------- | ------ | -------------------------------------------------------- |
| 7   | Magic link by email                    | Soon   | [magic-link](../packages/magic-link/README.md)           |
| 8   | Email OTP                              | Soon   | [otp](../packages/otp/README.md)                         |
| 9   | SMS OTP                                | Soon   | [otp](../packages/otp/README.md)                         |
| 10  | WhatsApp OTP                           | Soon   | [otp](../packages/otp/README.md)                         |
| 11  | Voice call OTP                         | Soon   | [otp](../packages/otp/README.md)                         |
| 12  | Flash call or missed-call verification | Soon   | [otp](../packages/otp/README.md)                         |
| 13  | Silent network auth                    | Soon   | [otp](../packages/otp/README.md)                         |
| 14  | Push approval                          | Soon   | [device-approval](../packages/device-approval/README.md) |
| 15  | QR code login                          | Soon   | [device-approval](../packages/device-approval/README.md) |

### C. Social and OAuth

| #   | Type                                                                           | Status | Module                               |
| --- | ------------------------------------------------------------------------------ | ------ | ------------------------------------ |
| 16  | Google                                                                         | Soon   | [oauth](../packages/oauth/README.md) |
| 17  | Apple                                                                          | Soon   | [oauth](../packages/oauth/README.md) |
| 18  | Facebook                                                                       | Soon   | [oauth](../packages/oauth/README.md) |
| 19  | X                                                                              | Soon   | [oauth](../packages/oauth/README.md) |
| 20  | GitHub                                                                         | Soon   | [oauth](../packages/oauth/README.md) |
| 21  | Microsoft                                                                      | Soon   | [oauth](../packages/oauth/README.md) |
| 22  | LinkedIn                                                                       | Soon   | [oauth](../packages/oauth/README.md) |
| 23  | Discord                                                                        | Soon   | [oauth](../packages/oauth/README.md) |
| 24  | Slack, Twitch, Spotify, Reddit, GitLab, Bitbucket, TikTok, Snapchat, Instagram | Soon   | [oauth](../packages/oauth/README.md) |
| 25  | WeChat, LINE, Kakao, Naver, VK, Yandex                                         | Soon   | [oauth](../packages/oauth/README.md) |
| 26  | Generic OAuth 2 and OpenID Connect                                             | Soon   | [oauth](../packages/oauth/README.md) |
| 27  | Google One Tap                                                                 | Soon   | [oauth](../packages/oauth/README.md) |
| 28  | Truecaller                                                                     | Soon   | [oauth](../packages/oauth/README.md) |

### D. Passkeys and devices

| #   | Type                   | Status | Module                                   |
| --- | ---------------------- | ------ | ---------------------------------------- |
| 29  | Passkeys and WebAuthn  | Soon   | [passkey](../packages/passkey/README.md) |
| 30  | Hardware security keys | Soon   | [passkey](../packages/passkey/README.md) |
| 31  | Device biometrics      | Soon   | [passkey](../packages/passkey/README.md) |

### E. Enterprise

| #   | Type                      | Status | Module                           |
| --- | ------------------------- | ------ | -------------------------------- |
| 32  | SAML SSO                  | Soon   | [sso](../packages/sso/README.md) |
| 33  | Enterprise OIDC SSO       | Soon   | [sso](../packages/sso/README.md) |
| 34  | LDAP and Active Directory | Soon   | [sso](../packages/sso/README.md) |
| 35  | SCIM user provisioning    | Soon   | [sso](../packages/sso/README.md) |

### F. Tokens and APIs

| #   | Type                          | Status | Module                                                   |
| --- | ----------------------------- | ------ | -------------------------------------------------------- |
| 36  | JWT access and refresh tokens | Done   | [core](../packages/core/README.md#sessions)              |
| 37  | Opaque bearer tokens          | Soon   | [api-keys](../packages/api-keys/README.md)               |
| 38  | API keys                      | Soon   | [api-keys](../packages/api-keys/README.md)               |
| 39  | Personal access tokens        | Soon   | [api-keys](../packages/api-keys/README.md)               |
| 40  | OAuth client credentials      | Soon   | [api-keys](../packages/api-keys/README.md)               |
| 41  | Device code flow              | Soon   | [device-approval](../packages/device-approval/README.md) |
| 42  | mTLS client certificates      | Soon   | [api-keys](../packages/api-keys/README.md)               |

### G. Session styles

| #   | Type                                | Status | Module                                         |
| --- | ----------------------------------- | ------ | ---------------------------------------------- |
| 43  | Server sessions with a cookie       | Done   | [core](../packages/core/README.md#sessions)    |
| 44  | Stateless JWT                       | Partly | [core](../packages/core/README.md#coming-soon) |
| 45  | Remember-me                         | Soon   | [core](../packages/core/README.md#coming-soon) |
| 46  | Single sign-on across your own apps | Soon   | [sso](../packages/sso/README.md)               |

### H. Second factor

| #   | Type                               | Status | Module                           |
| --- | ---------------------------------- | ------ | -------------------------------- |
| 47  | TOTP authenticator apps            | Soon   | [mfa](../packages/mfa/README.md) |
| 48  | SMS or email code                  | Soon   | [mfa](../packages/mfa/README.md) |
| 49  | Backup codes                       | Soon   | [mfa](../packages/mfa/README.md) |
| 50  | Push or passkey as a second factor | Soon   | [mfa](../packages/mfa/README.md) |

### I. Other

| #   | Type                                  | Status | Module                                           |
| --- | ------------------------------------- | ------ | ------------------------------------------------ |
| 51  | Web3 wallets: Ethereum and Solana     | Soon   | [web3](../packages/web3/README.md)               |
| 52  | Anonymous or guest login              | Soon   | [guest](../packages/guest/README.md)             |
| 53  | Invite-only or admin-created accounts | Soon   | [admin](../packages/admin/README.md)             |
| 54  | Impersonation                         | Soon   | [admin](../packages/admin/README.md)             |
| 55  | National digital ID                   | Soon   | [national-id](../packages/national-id/README.md) |

Number 44 is partly done: `auth.api.verifyAccessToken` checks a token without the database, but `getSession` still reads it, so that a revoked session stops working at once.

## Signup flows

| Flow                               | Status | Module                                         |
| ---------------------------------- | ------ | ---------------------------------------------- |
| Self signup                        | Done   | [password](../packages/password/README.md)     |
| Verify email first                 | Done   | [password](../packages/password/README.md)     |
| Verify phone first                 | Soon   | [otp](../packages/otp/README.md)               |
| Invite link                        | Soon   | [admin](../packages/admin/README.md)           |
| Waitlist or approval               | Soon   | [admin](../packages/admin/README.md)           |
| Progressive profiling              | Soon   | [core](../packages/core/README.md#coming-soon) |
| Account linking for the same email | Soon   | [oauth](../packages/oauth/README.md)           |
