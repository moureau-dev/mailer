import { afterEach, describe, expect, test } from "bun:test";
import { leaveQuestion, setLeaveGuard } from "./guard.ts";

afterEach(() => setLeaveGuard(null));

describe("the leave guard", () => {
  test("asks nothing when no screen has set one", () => {
    expect(leaveQuestion()).toBeNull();
  });

  test("asks what the screen says, evaluated at the moment of leaving", () => {
    let dirty = false;
    setLeaveGuard(() => (dirty ? "Discard your changes?" : null));
    expect(leaveQuestion()).toBeNull();
    dirty = true;
    expect(leaveQuestion()).toBe("Discard your changes?");
  });

  test("asks nothing once the screen has cleared it", () => {
    setLeaveGuard(() => "Discard your changes?");
    setLeaveGuard(null);
    expect(leaveQuestion()).toBeNull();
  });
});
