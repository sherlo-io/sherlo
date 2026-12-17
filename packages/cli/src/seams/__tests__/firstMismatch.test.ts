import { describe, expect, it } from "vitest";
import firstMismatch from "../firstMismatch";

describe("the first argument a pose and a command disagree about", () => {
  it("says nothing when every scripted argument matches", () => {
    expect(firstMismatch({ platform: "ios" }, { platform: "ios", extra: 1 })).toBeUndefined();
  });

  it("names the first scripted argument the command made differently", () => {
    expect(firstMismatch({ platform: "ios" }, { platform: "android" })).toBe(
      'the pose scripts it with `platform` = "ios", and the command made it with "android"',
    );
  });

  it("compares platforms as a set, so their order does not matter", () => {
    expect(
      firstMismatch({ platforms: ["android", "ios"] }, { platforms: ["ios", "android"] }),
    ).toBeUndefined();
    expect(firstMismatch({ platforms: ["android"] }, { platforms: ["ios", "android"] })).toContain(
      "`platforms`",
    );
  });

  it("does not take two texts with the same letters for the same set of platforms", () => {
    expect(firstMismatch({ platforms: "ios" }, { platforms: "soi" })).toContain("`platforms`");
  });
});
