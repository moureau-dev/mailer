import { describe, expect, test } from "bun:test";
import { parseArgs, parsePairs } from "./args.ts";

describe("parseArgs", () => {
  test("splits positionals and valued flags", () => {
    const parsed = parseArgs({ argv: ["create", "ci", "--name", "billing"] });

    expect(parsed.positionals).toEqual(["create", "ci"]);
    expect(parsed.flags).toEqual({ name: ["billing"] });
    expect(parsed.switches).toEqual([]);
  });

  test("--name=value and --name value agree", () => {
    const withEquals = parseArgs({ argv: ["--to=ana@example.com"] });
    const withSpace = parseArgs({ argv: ["--to", "ana@example.com"] });

    expect(withEquals.flags).toEqual(withSpace.flags);
    expect(withEquals.flags.to).toEqual(["ana@example.com"]);
  });

  test("a repeated flag keeps both values in order", () => {
    const parsed = parseArgs({ argv: ["--to", "a@example.com", "--to", "b@example.com"] });

    expect(parsed.flags.to).toEqual(["a@example.com", "b@example.com"]);
  });

  test("a listed switch takes no value and leaves the next word positional", () => {
    const parsed = parseArgs({ argv: ["--text", "file.html"], switches: ["text"] });

    expect(parsed.switches).toEqual(["text"]);
    expect(parsed.flags).toEqual({});
    expect(parsed.positionals).toEqual(["file.html"]);
  });

  test("a valued flag at the end throws naming it", () => {
    expect(() => parseArgs({ argv: ["--to"] })).toThrow(/--to/);
  });

  test("a valued flag followed by another flag throws naming it", () => {
    expect(() => parseArgs({ argv: ["--to", "--cc", "a@example.com"] })).toThrow(/--to/);
  });

  test("everything after -- is positional", () => {
    const parsed = parseArgs({ argv: ["keys", "--", "--to", "a@example.com"] });

    expect(parsed.positionals).toEqual(["keys", "--to", "a@example.com"]);
    expect(parsed.flags).toEqual({});
    expect(parsed.switches).toEqual([]);
  });
});

describe("parsePairs", () => {
  test("reads one pair", () => {
    expect(parsePairs(["name=Ada"])).toEqual({ name: "Ada" });
  });

  test("a value may contain =", () => {
    expect(parsePairs(["filter=a=b"])).toEqual({ filter: "a=b" });
  });

  test("a pair with no = throws", () => {
    expect(() => parsePairs(["name"])).toThrow(/name/);
  });

  test("an empty name throws", () => {
    expect(() => parsePairs(["=Ada"])).toThrow(/=Ada/);
  });
});
