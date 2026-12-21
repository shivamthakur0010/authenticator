import { expect, it } from "vitest";
import type { DatabaseAdapter, NewSession, NewUser } from "@authkit-js/core";

const later = () => new Date(Date.now() + 60_000);

/** Options for `adapterContract`. */
export interface ContractOptions {
  /** Leave out the rollback test, for databases without transactions. */
  skipTransactions?: boolean;
}

/**
 * Behaviour that every database adapter must have. Call it inside a Vitest test file.
 *
 * The tables must exist and include the password plugin's columns, with usernames on.
 *
 * @example
 * ```ts
 * adapterContract(() => myAdapter(db));
 * ```
 */
export function adapterContract(create: () => DatabaseAdapter, options: ContractOptions = {}) {
  const newUser = (email: string | null = `${crypto.randomUUID()}@example.com`): NewUser => ({
    id: crypto.randomUUID(),
    email,
    emailVerified: null,
    name: null,
    image: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const newAccount = (userId: string, accountId = userId) => ({
    id: crypto.randomUUID(),
    userId,
    providerId: "password",
    accountId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const newSession = (userId: string): NewSession => ({
    id: crypto.randomUUID(),
    userId,
    kind: "refresh",
    tokenHash: crypto.randomUUID(),
    previousTokenHash: null,
    rotatedAt: null,
    amr: ["pwd", "otp"],
    expiresAt: later(),
    createdAt: new Date(),
    ipAddress: null,
    userAgent: null,
  });

  it("stores, finds and updates users", async () => {
    const db = create();
    const user = await db.createUser({ ...newUser(), username: `u${Date.now()}` });
    expect(await db.getUserById(user.id)).toMatchObject({ email: user.email });
    expect(await db.getUserByEmail(user.email!)).toMatchObject({ id: user.id });
    expect(await db.getUserByField("username", user.username as string)).toMatchObject({
      id: user.id,
    });
    const updated = await db.updateUser(user.id, { name: "Ann", emailVerified: new Date(5000) });
    expect(updated).toMatchObject({ name: "Ann", emailVerified: new Date(5000) });
    expect(updated.updatedAt).toBeInstanceOf(Date);
    await expect(db.updateUser("missing", { name: "x" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await db.getUserById("missing")).toBeNull();
  });

  it("enforces unique emails but allows many users without one", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    await expect(db.createUser(newUser(user.email))).rejects.toMatchObject({ code: "CONFLICT" });
    await db.createUser(newUser(null));
    await db.createUser(newUser(null));
  });

  it("links, updates and unlinks accounts", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    const account = await db.linkAccount(newAccount(user.id));
    await expect(db.linkAccount(newAccount(user.id))).rejects.toMatchObject({ code: "CONFLICT" });
    await db.updateAccount(account.id, { passwordHash: "h" });
    expect(await db.getAccount("password", user.id)).toMatchObject({ passwordHash: "h" });
    expect(await db.listAccounts(user.id)).toHaveLength(1);
    await db.unlinkAccount(account.id);
    expect(await db.getAccount("password", user.id)).toBeNull();
  });

  it("stores and deletes sessions", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    const [a, b, c] = [newSession(user.id), newSession(user.id), newSession(user.id)];
    for (const session of [a, b, c]) await db.createSession(session);
    expect(await db.getSession(a.id)).toEqual(a);
    expect(await db.getSessionByTokenHash(b.tokenHash)).toEqual(b);
    const expiresAt = new Date(Date.now() + 120_000);
    expect(await db.updateSession(a.id, { expiresAt })).toEqual({ ...a, expiresAt });
    // Some drivers count changed rows rather than matched ones, so this must not look missing.
    expect(await db.updateSession(a.id, { expiresAt })).toEqual({ ...a, expiresAt });
    await db.deleteSession(b.id);
    await db.deleteSession(b.id);
    expect(await db.deleteUserSessions(user.id, a.id)).toBe(1);
    expect((await db.listSessions(user.id)).map((s) => s.id)).toEqual([a.id]);
  });

  it("rotates a session only once per hash", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    const session = await db.createSession(newSession(user.id));
    const rotate = () =>
      db.rotateSession(session.id, session.tokenHash, {
        tokenHash: crypto.randomUUID(),
        previousTokenHash: session.tokenHash,
        rotatedAt: new Date(),
        expiresAt: later(),
      });
    const results = await Promise.all([rotate(), rotate(), rotate()]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("uses a verification token only once", async () => {
    const db = create();
    const token = {
      id: crypto.randomUUID(),
      purpose: "verify",
      identifier: crypto.randomUUID(),
      userId: null,
      tokenHash: crypto.randomUUID(),
      attempts: 0,
      expiresAt: later(),
    };
    await db.createVerificationToken(token);
    expect(await db.getVerificationToken("verify", token.identifier)).toEqual(token);
    expect(await db.useVerificationToken("other", token.tokenHash)).toBeNull();
    const uses = await Promise.all(
      [1, 2, 3].map(() => db.useVerificationToken("verify", token.tokenHash)),
    );
    expect(uses.filter(Boolean)).toHaveLength(1);
    await db.createVerificationToken(token);
    await db.deleteVerificationTokens("verify", token.identifier);
    expect(await db.getVerificationToken("verify", token.identifier)).toBeNull();
  });

  it("increments atomically", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    const account = await db.linkAccount({ ...newAccount(user.id), failedAttempts: 0 });
    const values = await Promise.all(
      [1, 2, 3, 4].map(() => db.increment("account", account.id, "failedAttempts")),
    );
    expect(values.sort()).toEqual([1, 2, 3, 4]);
  });

  it.skipIf(options.skipTransactions)("rolls a failed transaction back", async () => {
    const db = create();
    const user = newUser();
    await expect(
      db.transaction(async (tx) => {
        await tx.createUser(user);
        throw new Error("stop");
      }),
    ).rejects.toThrow("stop");
    expect(await db.getUserById(user.id)).toBeNull();
  });

  it("deletes everything that belongs to a user", async () => {
    const db = create();
    const user = await db.createUser(newUser());
    await db.linkAccount(newAccount(user.id));
    const session = await db.createSession(newSession(user.id));
    await db.deleteUser(user.id);
    expect(await db.getUserById(user.id)).toBeNull();
    expect(await db.getAccount("password", user.id)).toBeNull();
    expect(await db.getSession(session.id)).toBeNull();
  });
}
