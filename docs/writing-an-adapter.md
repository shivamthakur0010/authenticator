# Writing a database adapter

The easiest way is `createAdapter` from `@authkit-js/core`. You give it [seven basic operations](../packages/core/src/adapters/create-adapter.ts), such as `create` and `findOne`, and it builds the rest. The [Drizzle adapter](../packages/adapter-drizzle/src/index.ts) is a complete example.

For full control, implement [`DatabaseAdapter`](../packages/core/src/types/adapter.ts) yourself, as the [memory adapter](../packages/core/src/adapters/memory.ts) does.

Security depends on these methods being atomic:

- **`rotateSession`** updates only if the stored hash still equals `expectedHash`, and otherwise returns null. Put the hash in the `WHERE` clause.
- **`useVerificationToken`** returns a token to one caller only. Use `DELETE ... RETURNING`, or check the number of deleted rows.
- **`increment`** adds in the database, rather than reading and writing back.
- **`transaction`** undoes every write when the callback throws.

Also:

- Throw `new AuthError("CONFLICT")` when a unique constraint fails.
- Enforce uniqueness for `user.email`, `user.username`, `account (providerId, accountId)`, `session.tokenHash` and `verificationToken.tokenHash`.
- Return null for a missing row, and `Date` objects for dates.

Test it with [`@authkit-js/adapter-test`](../packages/adapter-test/README.md). It checks each method, then signs up and signs in with cookies, with tokens, and with both:

```ts
import { adapterContract, adapterIntegration } from "@authkit-js/adapter-test";

adapterContract(() => myAdapter(client));
adapterIntegration(() => myAdapter(client));
```
