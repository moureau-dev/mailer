import { describe, expect, test } from "bun:test";
import { unfinishedColourClasses, withClassHint } from "./hints.ts";

describe("unfinishedColourClasses", () => {
  test("finds a colour with nothing after the hash, and one whose bracket is not closed", () => {
    expect(unfinishedColourClasses(`<Text className="p-3 bg-[#] text-white">`)).toEqual(["bg-[#]"]);
    expect(unfinishedColourClasses(`<Text className="text-[#12 p-3">`)).toEqual(["text-[#12"]);
    expect(unfinishedColourClasses(`<Text className="border-[#">`)).toEqual(["border-[#"]);
  });

  test("finds a hex of the wrong length or with other characters", () => {
    expect(unfinishedColourClasses(`className="bg-[#12] text-[#12345] border-[#zzz]"`)).toEqual([
      "bg-[#12]",
      "text-[#12345]",
      "border-[#zzz]",
    ]);
  });

  test("leaves whole colours alone: three, four, six and eight digits, in either letter case", () => {
    expect(
      unfinishedColourClasses(`className="bg-[#fff] text-[#FFFA] border-[#cccccc] ring-[#5F51E880] bg-[#8898aa]/50"`),
    ).toEqual([]);
  });

  test("keeps a variant with its class, and names each class once", () => {
    expect(unfinishedColourClasses(`"hover:bg-[#] sm:dark:text-[#1" 'hover:bg-[#]'`)).toEqual([
      "hover:bg-[#]",
      "sm:dark:text-[#1",
    ]);
  });

  test("other arbitrary values, and hashes that are not in a class, are not colours", () => {
    expect(
      unfinishedColourClasses(`className="text-[16px] w-[calc(100%-2px)] rounded-[3px]" href="https://x.test/#top" {"#"}`),
    ).toEqual([]);
  });

  test("a source with no classes has none", () => {
    expect(unfinishedColourClasses("export default () => null;")).toEqual([]);
  });
});

describe("withClassHint", () => {
  test("names the one class", () => {
    expect(withClassHint({ message: "Hex or identifier is expected", source: `className="bg-[#]"` })).toBe(
      "Hex or identifier is expected. Check this Tailwind class, whose colour is not a complete hex value: `bg-[#]`",
    );
  });

  test("names several", () => {
    expect(withClassHint({ message: "Boom", source: `className="bg-[#] text-[#1"` })).toBe(
      "Boom. Check these Tailwind classes, whose colours are not a complete hex value: `bg-[#]`, `text-[#1`",
    );
  });

  test("leaves the message alone when the source has no such class", () => {
    expect(withClassHint({ message: "name is not defined", source: `className="bg-[#fff]"` })).toBe(
      "name is not defined",
    );
  });
});
