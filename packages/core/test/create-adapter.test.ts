import { describe, expect, it, vi } from "vitest";
import { adapterContract, adapterIntegration } from "../../adapter-test/src/index.js";
import {
  AuthError,
  createAdapter,
  createAuth,
  isUniqueViolation,
  resolveSchema,
} from "../src/index.js";
import type { AdapterDriver, Condition, Fields } from "../src/index.js";

/** A small driver over arrays, storing values the way SQLite would. */
function arrayDriver(tables = new Map<string, Fields[]>()): AdapterDriver {
  const rows = (model: string) => tables.get(model) ?? tables.set(model, []).get(model)!;
  const match = (row: Fields, where: Condition[]) =>
    where.every(({ field, op, value }) => ((row[field] ?? null) === value) === (op === "eq"));
  const unique: Record<string, string[][]> = {
    user: [["email"], ["username"]],
    account: [["providerId", "accountId"]],
    session: [["tokenHash"]],
    verificationToken: [["tokenHash"]],
  };
  const check = (model: string, row: Fields, self?: Fields) => {
    for (const fields of [["id"], ...(unique[model] ?? [])]) {
      if (fields.some((f) => row[f] == null)) continue;
      if (rows(model).some((r) => r !== self && fields.every((f) => r[f] === row[f]))) {
        throw Object.assign(new Error("UNIQUE constraint failed"), { code: "SQLITE_CONSTRAINT" });
      }
    }
  };
  return {
    async create(model, data) {
      check(model, data);
      rows(model).push({ ...data });
    },
    findOne: async (model, where) => {
      const row = rows(model).find((r) => match(r, where));
      return row ? { ...row } : null;
    },
    findMany: async (model, where) =>
      rows(model)
        .filter((r) => match(r, where))
        .map((r) => ({ ...r })),
    async update(model, where, data) {
      const found = rows(model).filter((r) => match(r, where));
      for (const row of found) {
        check(model, { ...row, ...data }, row);
        Object.assign(row, data);
      }
      return found.length;
    },
    async delete(model, where) {
      const all = rows(model);
      const kept = all.filter((r) => !match(r, where));
      tables.set(model, kept);
      return all.length - kept.length;
    },
    async increment(model, id, field, by) {
      const row = rows(model).find((r) => r.id === id)!;
      row[field] = Number(row[field] ?? 0) + by;
      return row[field] as number;
    },
    async transaction(fn) {
      const snapshot = structuredClone(tables);
      try {
        return await fn(this);
      } catch (error) {
        tables.clear();
        for (const [k, v] of snapshot) tables.set(k, v);
        throw error;
      }
    },
  };
}

const sqliteLike = () => {
  const adapter = createAdapter({
    driver: arrayDriver(),
    capabilities: { dates: false, booleans: false },
  });
  adapter.useSchema!(
    createAuth({ secret: "x".repeat(32), baseURL: "http://x", adapter: adapter, plugins: [] })
      .schema,
  );
  return adapter;
};

describe("createAdapter", () => {
  adapterContract(sqliteLike);
  adapterIntegration(sqliteLike);

  it("stores dates and JSON as text when the database lacks them", async () => {
    const tables = new Map<string, Fields[]>();
    const adapter = createAdapter({ driver: arrayDriver(tables), capabilities: { dates: false } });
    const session = await adapter.createSession({
      id: "s",
      userId: "u",
      kind: "cookie",
      tokenHash: "h",
      previousTokenHash: null,
      rotatedAt: null,
      amr: ["pwd"],
      expiresAt: new Date(1000),
      createdAt: new Date(2000),
      ipAddress: null,
      userAgent: null,
    });
    expect(tables.get("session")![0]).toMatchObject({
      amr: '["pwd"]',
      expiresAt: "1970-01-01T00:00:01.000Z",
    });
    expect(session.amr).toEqual(["pwd"]);
    expect(await adapter.getSession("s")).toEqual(session);
  });

  it("works without transactions", async () => {
    const driver: AdapterDriver = { ...arrayDriver(), transaction: undefined };
    const adapter = createAdapter({ driver });
    expect(await adapter.transaction(async () => 1)).toBe(1);
  });
});

describe("schema", () => {
  it("adds plugin columns and tables", () => {
    const schema = resolveSchema([
      {
        id: "p",
        schema: {
          extend: { user: { nick: { type: "string" } } },
          models: { apiKey: { label: { type: "string", required: true } } },
        },
      },
    ]);
    expect(schema.user!.fields.nick).toEqual({ type: "string" });
    expect(Object.keys(schema.apiKey!.fields)).toEqual(["id", "label"]);
    expect(schema.account!.unique).toEqual([["providerId", "accountId"]]);
  });

  it("rejects clashes", () => {
    const plugin = {
      id: "p",
      schema: { extend: { user: { email: { type: "string" as const } } } },
    };
    expect(() => resolveSchema([plugin])).toThrow(/redefines user.email/);
  });

  it("recognises unique violations from common drivers", () => {
    for (const error of [
      { code: "23505" },
      { errno: 1062 },
      { code: 11000 },
      { name: "SequelizeUniqueConstraintError" },
      { message: "UNIQUE constraint failed: user.email" },
      { driverError: { code: "23505" } },
      new Error("wrapped", { cause: { code: "ER_DUP_ENTRY" } }),
    ]) {
      expect(isUniqueViolation(error)).toBe(true);
    }
    expect(isUniqueViolation(new Error("timeout"))).toBe(false);
    expect(new AuthError("CONFLICT").status).toBe(409);
  });
});

describe("no adapter", () => {
  const base = { secret: "x".repeat(32), baseURL: "http://localhost" };

  it("uses memory with a warning during development", async () => {
    const onError = vi.fn();
    const auth = createAuth({ ...base, onError });
    expect(onError.mock.calls[0]![0].message).toMatch(/in-memory database/);
    expect(await auth.api.listSessions("x")).toEqual([]);
  });

  it("refuses to start in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(() => createAuth(base)).toThrow(/Pass an `adapter`/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
