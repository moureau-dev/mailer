import { describe, expect, test } from "bun:test";
import type { ApiKey } from "../api.ts";
import {
  MAX_NAME_LENGTH,
  afterDelete,
  maskedPrefix,
  nameProblem,
  revealedHeading,
  withCreated,
  withReplaced,
  withoutKey,
  type Revealed,
} from "./keys.ts";

function apiKey(fields: Partial<ApiKey> & { id: string }): ApiKey {
  return {
    name: `Key ${fields.id}`,
    prefix: "mlr_abcdefgh",
    createdBy: "ada@example.com",
    createdAt: 1_800_000_000,
    rotatedAt: null,
    lastUsedAt: null,
    ...fields,
  };
}

function ids(keys: ApiKey[]): string[] {
  return keys.map((key) => key.id);
}

describe("nameProblem", () => {
  test("an empty name has no answer", () => {
    expect(nameProblem("")).toBe("Give the key a name.");
  });

  test("a name of spaces only has no answer", () => {
    expect(nameProblem("   ")).toBe("Give the key a name.");
  });

  test("a name of exactly the maximum length is fine", () => {
    expect(nameProblem("a".repeat(MAX_NAME_LENGTH))).toBeNull();
  });

  test("a name one over the maximum length is refused", () => {
    expect(nameProblem("a".repeat(MAX_NAME_LENGTH + 1))).toBe(
      `A name can be at most ${MAX_NAME_LENGTH} characters.`,
    );
  });

  test("spaces around a name do not count toward its length", () => {
    expect(nameProblem(` ${"a".repeat(MAX_NAME_LENGTH)} `)).toBeNull();
  });
});

describe("maskedPrefix", () => {
  test("starts with the prefix and ends with an ellipsis", () => {
    expect(maskedPrefix({ prefix: "mlr_abcdefgh" })).toBe("mlr_abcdefgh…");
  });
});

describe("withCreated", () => {
  test("puts the new key first and keeps the rest in order", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    expect(ids(withCreated({ keys, key: apiKey({ id: "new" }) }))).toEqual(["new", "a", "b"]);
  });

  test("does not mutate the list it was given", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    const before = [...keys];
    withCreated({ keys, key: apiKey({ id: "new" }) });
    expect(keys).toEqual(before);
  });
});

describe("withReplaced", () => {
  test("swaps the key in its place and keeps the order", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" }), apiKey({ id: "c" })];
    const rotated = apiKey({ id: "b", name: "Rotated", rotatedAt: 1_800_000_100 });
    const result = withReplaced({ keys, key: rotated });
    expect(ids(result)).toEqual(["a", "b", "c"]);
    expect(result[1]).toEqual(rotated);
  });

  test("leaves the list alone for an id it does not hold", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    expect(withReplaced({ keys, key: apiKey({ id: "missing" }) })).toEqual(keys);
  });

  test("does not mutate the list it was given", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    const before = [...keys];
    withReplaced({ keys, key: apiKey({ id: "a", name: "Rotated" }) });
    expect(keys).toEqual(before);
  });
});

describe("withoutKey", () => {
  test("removes exactly the key with that id", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" }), apiKey({ id: "c" })];
    expect(ids(withoutKey({ keys, id: "b" }))).toEqual(["a", "c"]);
  });

  test("keeps the list whole for an id it does not hold", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    expect(withoutKey({ keys, id: "missing" })).toEqual(keys);
  });

  test("does not mutate the list it was given", () => {
    const keys = [apiKey({ id: "a" }), apiKey({ id: "b" })];
    const before = [...keys];
    withoutKey({ keys, id: "a" });
    expect(keys).toEqual(before);
  });
});

describe("revealedHeading", () => {
  test("a created key", () => {
    expect(revealedHeading({ name: "Worker", reason: "created" })).toBe("New key: Worker");
  });

  test("a rotated key", () => {
    expect(revealedHeading({ name: "Worker", reason: "rotated" })).toBe("Rotated key: Worker");
  });
});

describe("afterDelete", () => {
  const revealed: Revealed = {
    keyId: "a",
    name: "Worker",
    reason: "created",
    secret: "mlr_secret",
  };

  test("clears the panel when it was showing the deleted key", () => {
    expect(afterDelete({ revealed, id: "a" })).toBeNull();
  });

  test("leaves the panel when a different key was deleted", () => {
    expect(afterDelete({ revealed, id: "b" })).toEqual(revealed);
  });

  test("stays empty when there was no panel", () => {
    expect(afterDelete({ revealed: null, id: "a" })).toBeNull();
  });
});
