# @authkit-js/oauth

**Coming soon. This version is a placeholder with no code yet.** Social and OAuth sign-in for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in with Google, Apple, GitHub and other providers, and with any OAuth 2 or OpenID Connect provider.

## What it will do

- Google (#16)
- Apple (#17)
- Facebook (#18)
- X (#19)
- GitHub (#20)
- Microsoft (#21)
- LinkedIn (#22)
- Discord (#23)
- Others: Slack, Twitch, Spotify, Reddit, GitLab, Bitbucket, TikTok, Snapchat and Instagram (#24)
- Regional providers: WeChat, LINE, Kakao, Naver, VK and Yandex (#25)
- Generic OAuth 2 and OpenID Connect, for any provider (#26)
- Google One Tap (#27)
- Truecaller login, India (#28)
- Signup: link accounts when the same email address appears (signup flow)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { oauth } from "@authkit-js/oauth";

createAuth({
  /* ... */
  plugins: [oauth({ google: { clientId, clientSecret }, github: { clientId, clientSecret } })],
});
```

## Builds on

- The plugin system, for the redirect and callback routes
- The `account` table, which already stores one row per provider
- Sessions, cookies and JWTs from core, unchanged

## Until then

Nothing yet.

MIT
