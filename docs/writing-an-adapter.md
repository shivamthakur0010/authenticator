# Writing a database adapter

Implement [`DatabaseAdapter`](../packages/core/src/types/adapter.ts). The [memory adapter](../packages/adapter-memory/src/index.ts) is the shortest complete example.

Security depends on these methods being atomic:

- **`rotateSession`** updates only if the stored hash still equals `expectedHash`, and otherwise returns null. Put the hash in the `WHERE` clause.
- **`useVerificationToken`** returns a token to one caller only. Use `DELETE ... RETURNING`, or check the number of deleted rows.
- **`increment`** adds in the database, rather than reading and writing back.
- **`transaction`** undoes every write when the callback throws.

Also:

- Throw `new AuthError("CONFLICT")` when a unique constraint fails.
- Enforce uniqueness for `user.email`, `user.username`, `account (providerId, accountId)`, `session.tokenHash` and `verificationToken.tokenHash`.
- Return null for a missing row, and `Date` objects for dates.

Run the shared [contract tests](../packages/adapter-memory/test/contract.ts) against your adapter:

```ts
adapterContract(() => myAdapter(client));
```
