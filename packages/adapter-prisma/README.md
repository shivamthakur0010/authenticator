# @authkit-js/adapter-prisma

Stores [`@authkit-js/core`](https://www.npmjs.com/package/@authkit-js/core) data with Prisma 6 or 7. It is tested with Prisma 7 on SQLite.

```sh
npm install @authkit-js/core @authkit-js/adapter-prisma
```

## Quick start

1. Copy the models from [`schema.prisma`](schema.prisma) into your own schema. After installing, it is at `node_modules/@authkit-js/adapter-prisma/schema.prisma`.
2. Run `npx prisma migrate dev`.
3. Pass your client to the adapter:

```ts
import { createAuth } from "@authkit-js/core";
import { prismaAdapter } from "@authkit-js/adapter-prisma";

const auth = createAuth({ /* ... */ adapter: prismaAdapter(prisma) });
```

You can add your own columns to `User`. If you rename a model, say which client property to use:

```ts
prismaAdapter(prisma, { models: { user: "authUser" } });
```

MIT
