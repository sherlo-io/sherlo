import { describe, expect, it } from "vitest";
import { withYarnJson } from "../installCommands";

describe("the command a package manager runs", () => {
  it("gets --json for Yarn 2+ alone, so its errors can be told from its warnings", () => {
    expect(withYarnJson("yarn@berry", "yarn add x")).toBe("yarn add x --json");
    expect(withYarnJson("yarn", "yarn add x")).toBe("yarn add x");
    expect(withYarnJson("npm", "npm i x")).toBe("npm i x");
    expect(withYarnJson("pnpm", "pnpm add x")).toBe("pnpm add x");
  });
});
