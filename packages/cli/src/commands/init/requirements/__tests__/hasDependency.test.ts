import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import hasDependency, { isDeclared, readAllDependencies } from "../hasDependency";

let packageJsonPaths: { current: string | null; monorepoRoot: string | null };

vi.mock("../findPackageJsonPaths", () => ({
  default: async () => packageJsonPaths,
}));

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "sherlo-has-dependency-"));
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

describe("a package.json's dependencies are read", () => {
  it("a package declared in either list is found, and one in neither is not", async () => {
    const packageJsonPath = path.join(tmpDir, "package.json");
    fs.writeFileSync(
      packageJsonPath,
      JSON.stringify({ dependencies: { expo: "~55.0.0" }, devDependencies: { jest: "29" } }),
    );

    expect(await readAllDependencies(packageJsonPath)).toEqual({ expo: "~55.0.0", jest: "29" });
    expect(await hasDependency(packageJsonPath, "jest")).toBe(true);
    expect(await hasDependency(packageJsonPath, "storybook")).toBe(false);
  });

  it("a package is declared when the app's own or the monorepo root's package.json lists it", async () => {
    const app = path.join(tmpDir, "app.json");
    const monorepoRoot = path.join(tmpDir, "root.json");
    fs.writeFileSync(app, JSON.stringify({ dependencies: { expo: "55" } }));
    fs.writeFileSync(monorepoRoot, JSON.stringify({ devDependencies: { jest: "29" } }));
    packageJsonPaths = { current: app, monorepoRoot };

    expect(await isDeclared("expo")).toBe(true);
    expect(await isDeclared("jest")).toBe(true);
    expect(await isDeclared("storybook")).toBe(false);
  });
});
