import { describe, expect, test } from "bun:test";
import { openTemporaryDatabase } from "../../testing.ts";
import { ApiKeysRepository } from "./apiKeys.ts";

function openRepository() {
  const handles = openTemporaryDatabase();
  return { handles, keys: new ApiKeysRepository(handles) };
}

const by = "ana@example.com";

describe("api keys", () => {
  test("create returns the stored key with a generated id and the fields given", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    expect(key.id).toBeString();
    expect(key.id.length).toBeGreaterThan(0);
    expect(key.name).toBe("billing");
    expect(key.prefix).toBe("mlr_abcd");
    expect(key.hash).toBe("hash-one");
    expect(key.createdBy).toBe(by);
    expect(key.createdAt).toBeGreaterThan(0);
    expect(key.rotatedAt).toBeNull();
    expect(key.lastUsedAt).toBeNull();
  });

  test("get and getByHash find a key and are null for something unknown", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    expect(keys.get(key.id)?.id).toBe(key.id);
    expect(keys.getByHash("hash-one")?.id).toBe(key.id);
    expect(keys.get("missing")).toBeNull();
    expect(keys.getByHash("missing")).toBeNull();
  });

  test("rotate replaces the prefix and hash and keeps the other fields", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    const rotated = keys.rotate({ id: key.id, prefix: "mlr_wxyz", hash: "hash-two" });

    expect(rotated).not.toBeNull();
    expect(rotated?.prefix).toBe("mlr_wxyz");
    expect(rotated?.hash).toBe("hash-two");
    expect(rotated?.rotatedAt).toBeGreaterThan(0);
    expect(rotated?.id).toBe(key.id);
    expect(rotated?.name).toBe(key.name);
    expect(rotated?.createdBy).toBe(key.createdBy);
    expect(rotated?.createdAt).toBe(key.createdAt);
    expect(keys.getByHash("hash-one")).toBeNull();
    expect(keys.getByHash("hash-two")?.id).toBe(key.id);
  });

  test("rotate keeps a lastUsedAt set earlier", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });
    keys.touch({ id: key.id, at: 1234 });

    const rotated = keys.rotate({ id: key.id, prefix: "mlr_wxyz", hash: "hash-two" });

    expect(rotated?.lastUsedAt).toBe(1234);
    expect(rotated?.rotatedAt).not.toBeNull();
  });

  test("rotate of an unknown id is null", () => {
    const { keys } = openRepository();
    expect(keys.rotate({ id: "missing", prefix: "mlr_wxyz", hash: "hash-two" })).toBeNull();
  });

  test("touch with an explicit time sets lastUsedAt to it", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    keys.touch({ id: key.id, at: 1234 });

    expect(keys.get(key.id)?.lastUsedAt).toBe(1234);
  });

  test("touch without a time sets lastUsedAt to a recent time", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });
    const before = Math.floor(Date.now() / 1000);

    keys.touch({ id: key.id });

    const after = Math.floor(Date.now() / 1000);
    const lastUsedAt = keys.get(key.id)?.lastUsedAt;
    expect(lastUsedAt).not.toBeNull();
    expect(lastUsedAt).toBeGreaterThanOrEqual(before);
    expect(lastUsedAt).toBeLessThanOrEqual(after);
  });

  test("touch of an unknown id does nothing", () => {
    const { keys } = openRepository();
    keys.touch({ id: "missing", at: 1234 });
    expect(keys.list()).toEqual([]);
  });

  test("list is newest first and ties break by name ascending", () => {
    const { handles, keys } = openRepository();
    const oldest = keys.create({ name: "oldest", prefix: "mlr_a", hash: "hash-a", by });
    const newest = keys.create({ name: "newest", prefix: "mlr_b", hash: "hash-b", by });
    const zebra = keys.create({ name: "Zebra", prefix: "mlr_c", hash: "hash-c", by });
    const alpha = keys.create({ name: "Alpha", prefix: "mlr_d", hash: "hash-d", by });
    const update = handles.db.query("UPDATE api_keys SET created_at = ? WHERE id = ?");
    update.run(100, oldest.id);
    update.run(300, newest.id);
    update.run(200, zebra.id);
    update.run(200, alpha.id);

    expect(keys.list().map((key) => key.id)).toEqual([newest.id, alpha.id, zebra.id, oldest.id]);
  });

  test("delete removes the row and is false for an unknown id", () => {
    const { keys } = openRepository();
    const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    expect(keys.delete(key.id)).toBe(true);
    expect(keys.get(key.id)).toBeNull();
    expect(keys.list()).toEqual([]);
    expect(keys.delete(key.id)).toBe(false);
    expect(keys.delete("missing")).toBe(false);
  });

  test("creating two keys with the same hash throws", () => {
    const { keys } = openRepository();
    keys.create({ name: "billing", prefix: "mlr_abcd", hash: "hash-one", by });

    expect(() => keys.create({ name: "other", prefix: "mlr_wxyz", hash: "hash-one", by })).toThrow();
  });
});
