# @authkit-js/web3

**Coming soon. This version is a placeholder with no code yet.** Web3 wallet sign-in for [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core).

Sign-in by signing a message with a crypto wallet.

## What it will do

- Sign-In with Ethereum (#51)
- Sign-In with Solana (#51)

Numbers refer to the [list of login types](../../docs/roadmap.md).

## Planned usage

A draft. The API may change before release.

```ts
import { web3 } from "@authkit-js/web3";

createAuth({
  /* ... */
  plugins: [web3({ ethereum: true, solana: true })],
});
```

## Builds on

- The plugin system
- `ctx.tokens` in core, for single-use nonces
- The `account` table, which stores the wallet address

## Until then

Nothing yet.

MIT
