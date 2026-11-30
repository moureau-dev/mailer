import { afterEach, describe, expect, test } from "bun:test";
import { ApiError, onAuthFailure, toApiError, unwrap } from "./api.ts";

afterEach(() => onAuthFailure(() => undefined));

const refused = (status: number, value: unknown) => Promise.resolve({ data: null, error: { status, value } });

describe("toApiError", () => {
  test("keeps the server's message, code, status and details", () => {
    const error = toApiError({
      status: 422,
      value: { error: "name is required", code: "MISSING_VARIABLE", details: { variable: "name" } },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("name is required");
    expect(error.code).toBe("MISSING_VARIABLE");
    expect(error.status).toBe(422);
    expect(error.details).toEqual({ variable: "name" });
  });

  test("a body without details has none", () => {
    expect(toApiError({ status: 404, value: { error: "not found", code: "NOT_FOUND" } }).details).toEqual({});
  });

  test("an answer that is not the server's shape is UNKNOWN with a plain message", () => {
    const html = toApiError({ status: 502, value: "<html>Bad Gateway</html>" });
    expect(html.code).toBe("UNKNOWN");
    expect(html.message).toBe("<html>Bad Gateway</html>");
    const empty = toApiError({ status: 500, value: null });
    expect(empty.code).toBe("UNKNOWN");
    expect(empty.message).toContain("500");
  });
});

describe("unwrap", () => {
  test("returns the data of a request that worked", async () => {
    expect(await unwrap(Promise.resolve({ data: { ok: true }, error: null }))).toEqual({ ok: true });
  });

  test("throws an ApiError for a refusal", async () => {
    const attempt = unwrap(refused(409, { error: "slug taken", code: "SLUG_TAKEN" }));
    expect(attempt).rejects.toBeInstanceOf(ApiError);
    expect(attempt).rejects.toMatchObject({ code: "SLUG_TAKEN", status: 409 });
  });

  test("a request that never reached the server is an ApiError too", async () => {
    expect(unwrap(Promise.reject(new TypeError("fetch failed")))).rejects.toMatchObject({
      code: "UNKNOWN",
      status: 0,
    });
  });

  test("tells the app when the session is gone or the account is not invited, and about nothing else", async () => {
    const seen: string[] = [];
    onAuthFailure((error) => seen.push(error.code));
    await unwrap(refused(401, { error: "sign in", code: "UNAUTHORIZED" })).catch(() => undefined);
    await unwrap(refused(403, { error: "not invited", code: "NOT_INVITED" })).catch(() => undefined);
    await unwrap(refused(404, { error: "not found", code: "NOT_FOUND" })).catch(() => undefined);
    await unwrap(refused(401, { error: "bad key", code: "INVALID_API_KEY" })).catch(() => undefined);
    expect(seen).toEqual(["UNAUTHORIZED", "NOT_INVITED"]);
  });
});
