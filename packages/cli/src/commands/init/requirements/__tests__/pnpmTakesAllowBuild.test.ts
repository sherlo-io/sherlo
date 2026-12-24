import { describe, expect, it } from "vitest";
import { pnpmTakesAllowBuild } from "../storybookUpgrade";

describe("pnpm add takes --allow-build from 10.4.0", () => {
  it.each([
    ["10.4.0", true],
    ["10.10.2", true],
    ["11.0.0", true],
    ["10.3.9", false],
    ["10.2.0", false],
    ["9.15.0", false],
  ])("pnpm %s: %s", (version, takesIt) => {
    expect(pnpmTakesAllowBuild(version)).toBe(takesIt);
  });

  it("compares pnpm versions through the shared version comparison", () => {
    // The shared comparison ignores build metadata and a pre-release tag after the core numbers.
    expect(pnpmTakesAllowBuild("10.4.0+sha.abc")).toBe(true);
    expect(pnpmTakesAllowBuild("10.4.0-rc.1")).toBe(true);
    expect(pnpmTakesAllowBuild("10.4")).toBe(false);
    expect(pnpmTakesAllowBuild("latest")).toBe(false);
    // A version short of three numbers that is clearly past the minimum still takes the flag.
    expect(pnpmTakesAllowBuild("11")).toBe(true);
    expect(pnpmTakesAllowBuild("10.5")).toBe(true);
    expect(pnpmTakesAllowBuild("10")).toBe(false);
    // Numbers after the third are not read.
    expect(pnpmTakesAllowBuild("10.4.0.1")).toBe(true);
    expect(pnpmTakesAllowBuild("10.3.9.7")).toBe(false);
    // Only the numbers before the first that is no number are read.
    expect(pnpmTakesAllowBuild("11.x")).toBe(true);
    expect(pnpmTakesAllowBuild("10.x")).toBe(false);
    expect(pnpmTakesAllowBuild("10.4.x")).toBe(false);
  });

  it("adds no flag when pnpm could not say its version", () => {
    expect(pnpmTakesAllowBuild(null)).toBe(false);
  });
});
