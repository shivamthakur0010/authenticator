# @yourscope/auth-adapter-memory

Keeps [`@yourscope/auth-core`](https://www.npmjs.com/package/@yourscope/auth-core) data in memory, for tests and local development. Everything is lost on restart, so do not use it in production.

```sh
npm install --save-dev @yourscope/auth-adapter-memory
```

## Quick start

```ts
import { createAuth } from "@yourscope/auth-core";
import { memoryAdapter } from "@yourscope/auth-adapter-memory";

const auth = createAuth({ /* ... */ adapter: memoryAdapter() });
```

MIT
