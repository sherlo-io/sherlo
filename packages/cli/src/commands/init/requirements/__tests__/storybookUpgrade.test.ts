import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import storybookUpgrade, { isStorybookPackage } from "../storybookUpgrade";

let root: string;

vi.mock("../../../../helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../helpers")>()),
  getCwd: () => root,
}));

vi.mock("../findPackageJsonPaths", () => ({
  default: async () => ({ current: path.join(root, "package.json"), monorepoRoot: null }),
}));

vi.mock("../../../../seams/workstation", () => ({
  workstation: () => ({ readPnpmVersion: async () => null }),
}));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-storybook-upgrade-"));
  fs.writeFileSync(path.join(root, "package-lock.json"), "{}");
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("the Storybook upgrade a refusal ends on", () => {
  it("removes the packages that ended at 8 with storybook, and adds the ones with a 10 release", async () => {
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({
        dependencies: {
          storybook: "8.6.4",
          "@storybook/react-native": "8.6.4",
          "@storybook/addon-essentials": "8.6.4",
          react: "19",
        },
      }),
    );

    const { commands } = await storybookUpgrade();

    expect(commands).toHaveLength(2);
    expect(commands[0]).toMatch(/uninstall @storybook\/addon-essentials storybook$/);
    expect(commands[1]).toContain("@storybook/react-native@^10 storybook@^10");
    expect(commands[1]).not.toContain("storybook@^10 storybook@^10");
  });

  it("names Storybook`s own packages: storybook and the @storybook scope", () => {
    expect(isStorybookPackage("storybook")).toBe(true);
    expect(isStorybookPackage("@storybook/react-native")).toBe(true);
    expect(isStorybookPackage("storybook-addon-something")).toBe(false);
  });
});
