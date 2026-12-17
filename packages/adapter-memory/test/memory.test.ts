import { adapterContract, adapterIntegration } from "@authkit-js/adapter-test";
import { expect, it } from "vitest";
import { memoryAdapter } from "../src/index.js";

adapterContract(() => memoryAdapter());
adapterIntegration(() => memoryAdapter());

it("gives plugins their own tables", async () => {
  const keys = memoryAdapter().collection<{ id: string; label: string }>("apiKey");
  await keys.create({ id: "1", label: "a" });
  expect(await keys.update({ id: "1" }, { label: "b" })).toBe(1);
  expect(await keys.findOne({ id: "1" })).toEqual({ id: "1", label: "b" });
  expect(await keys.findMany({ label: "b" })).toHaveLength(1);
  expect(await keys.delete({ id: "1" })).toBe(1);
  expect(await keys.findOne({ id: "1" })).toBeNull();
});

it("does not expose stored rows to mutation", async () => {
  const things = memoryAdapter().collection<{ id: string; tags: string[] }>("thing");
  const row = await things.create({ id: "1", tags: [] });
  row.tags.push("changed");
  expect((await things.findOne({ id: "1" }))!.tags).toEqual([]);
});
