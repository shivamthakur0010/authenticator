# @authkit-js/adapter-memory

Keeps [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data in memory, for tests and local development. Everything is lost on restart, so do not use it in production.

```sh
npm install --save-dev @authkit-js/adapter-memory
```

## Quick start

```ts
import { createAuth } from "@authkit-js/core";
import { memoryAdapter } from "@authkit-js/adapter-memory";

const auth = createAuth({ /* ... */ adapter: memoryAdapter() });
```

MIT
