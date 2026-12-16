import { describe, expect, it } from "vitest";
import { declaredDependencies } from "../projectJson";

describe("a project's declared dependencies", () => {
  it("reads a dependency from either list, and none from a missing file", () => {
    expect(declaredDependencies({ devDependencies: { a: "1" } })).toEqual({ a: "1" });
    expect(declaredDependencies({ dependencies: { a: "2" }, devDependencies: { b: "1" } })).toEqual(
      { a: "2", b: "1" },
    );
    expect(declaredDependencies(undefined)).toEqual({});
  });
});
