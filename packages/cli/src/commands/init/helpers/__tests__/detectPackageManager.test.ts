import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import detectPackageManager, { folderHoldingYarnLock } from "../detectPackageManager";

const madeFolders: string[] = [];

function projectWith(files: Record<string, string>): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "detect-package-manager-"));
  madeFolders.push(folder);
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), content);
  }
  return folder;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const folder of madeFolders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

const PACKAGE_JSON = JSON.stringify({ name: "app" });

describe("the package manager is read off the lockfile and the yarnPath", () => {
  it("reads a yarn.lock Yarn 1 wrote as Yarn 1", async () => {
    const folder = projectWith({
      "package.json": PACKAGE_JSON,
      "yarn.lock": '# yarn lockfile v1\n\n\nreact@19.3.0:\n  version "19.3.0"\n',
    });
    expect(await detectPackageManager(folder)).toBe("yarn");
  });

  it("reads a yarn.lock with the __metadata block as modern Yarn, with no packageManager field", async () => {
    const folder = projectWith({
      "package.json": PACKAGE_JSON,
      "yarn.lock": "__metadata:\n  version: 8\n  cacheKey: 10c0\n",
    });
    expect(await detectPackageManager(folder)).toBe("yarn@berry");
  });

  it("reads a .yarnrc.yml naming a yarnPath as modern Yarn", async () => {
    const folder = projectWith({
      "package.json": PACKAGE_JSON,
      "yarn.lock": "",
      ".yarnrc.yml": "yarnPath: .yarn/releases/yarn-4.3.1.cjs\n",
    });
    expect(await detectPackageManager(folder)).toBe("yarn@berry");
  });

  it("reads the lockfile of the workspace root above an app", async () => {
    const root = projectWith({
      "package.json": PACKAGE_JSON,
      "yarn.lock": "__metadata:\n  version: 8\n",
      "apps/mobile/package.json": PACKAGE_JSON,
    });
    expect(await detectPackageManager(path.join(root, "apps/mobile"))).toBe("yarn@berry");
  });

  it("leaves another manager as the detector names it", async () => {
    const folder = projectWith({ "package.json": PACKAGE_JSON, "package-lock.json": "{}" });
    expect(await detectPackageManager(folder)).toBe("npm");
  });

  it("names no manager when no lockfile and no packageManager field say one", async () => {
    const folder = projectWith({ "package.json": PACKAGE_JSON });
    await expect(detectPackageManager(folder)).rejects.toThrow(
      "Can't tell which package manager this app uses",
    );
  });

  it("two lockfiles are settled by the packageManager field beside them", async () => {
    const folder = projectWith({
      "package.json": JSON.stringify({ packageManager: "npm@10.0.0" }),
      "yarn.lock": "# yarn lockfile v1\n",
      "package-lock.json": "{}",
    });
    expect(await detectPackageManager(folder)).toBe("npm");
  });

  it("refuses two lockfiles in the workspace root above an app with none", async () => {
    const root = projectWith({
      "package.json": PACKAGE_JSON,
      "yarn.lock": "# yarn lockfile v1\n",
      "package-lock.json": "{}",
      "apps/mobile/package.json": PACKAGE_JSON,
    });
    await expect(detectPackageManager(path.join(root, "apps", "mobile"))).rejects.toThrow();
  });

  it("a package.json that is not JSON names no package manager", async () => {
    const folder = projectWith({ "package.json": '{ "packageManager": "pnpm@9.0.0"' });
    await expect(detectPackageManager(folder)).rejects.toThrow(
      "Can't tell which package manager this app uses",
    );
  });
});

describe("the folder holding the yarn.lock", () => {
  it("never counts the top of the disk, where no project lives", () => {
    const folder = projectWith({ "package.json": PACKAGE_JSON });
    const rootLock = path.join(path.parse(folder).root, "yarn.lock");
    const realExists = fs.existsSync;
    vi.spyOn(fs, "existsSync").mockImplementation((file) => file === rootLock || realExists(file));
    expect(folderHoldingYarnLock(folder)).toBeUndefined();
  });

  it("two lockfiles at the top of the disk are not refused, as no project lives there", async () => {
    const folder = projectWith({ "package.json": PACKAGE_JSON });
    const rootFolder = path.parse(folder).root;
    const rootLocks = [
      path.join(rootFolder, "yarn.lock"),
      path.join(rootFolder, "package-lock.json"),
    ];
    const realStat = fs.statSync;
    vi.spyOn(fs, "statSync").mockImplementation(((file: fs.PathLike, options?: object) =>
      rootLocks.includes(String(file))
        ? { isFile: () => true }
        : realStat(file, options as never)) as typeof fs.statSync);
    await expect(detectPackageManager(folder)).rejects.toThrow("Install your dependencies");
  });
});
