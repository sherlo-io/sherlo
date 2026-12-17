import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tmpDir: string;

vi.mock("../../../../helpers/getCwd", () => ({ default: vi.fn() }));

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "sherlo-check-project-"));
  const { default: getCwd } = await import("../../../../helpers/getCwd");
  vi.mocked(getCwd).mockReturnValue(tmpDir);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

async function writeJson(file: string, value: object): Promise<void> {
  await fs.promises.mkdir(path.dirname(path.join(tmpDir, file)), { recursive: true });
  await fs.promises.writeFile(path.join(tmpDir, file), JSON.stringify(value), "utf-8");
}

/** An app with Storybook installed, a Metro config of the given text and the given folders. */
async function checkAppWith(exportLine: string, folders: string[] = []): Promise<void> {
  const requireLine =
    "const withStorybook = require('@storybook/react-native/metro/withStorybook');";
  const metroConfig = `${requireLine}\n${exportLine}\n`;
  const dependencies = { "react-native": "0.82.0", "@storybook/react-native": "9.0.0" };
  await writeJson("package.json", { name: "app", dependencies });
  await writeJson("node_modules/react-native/package.json", { version: "0.82.0" });
  await writeJson("node_modules/@storybook/react-native/package.json", { version: "9.0.0" });
  await fs.promises.writeFile(path.join(tmpDir, "package-lock.json"), "{}", "utf-8");
  await fs.promises.writeFile(path.join(tmpDir, "metro.config.js"), metroConfig, "utf-8");
  for (const folder of folders) await fs.promises.mkdir(path.join(tmpDir, folder));

  const { default: checkProject } = await import("../checkProject");
  await checkProject(undefined);
}

describe("the project check reads the Metro config for its Storybook folder", () => {
  it("refuses a configPath setup cannot follow, naming the Metro config and the code", async () => {
    await expect(
      checkAppWith("module.exports = withStorybook(config, { configPath: pickFolder() });", [
        ".rnstorybook",
      ]),
    ).rejects.toThrow(
      /Setup can't tell which folder configPath names in metro\.config\.js[\s\S]*configPath: pickFolder\(\)/,
    );
  });

  it("passes a config that names a configPath folder the app has", async () => {
    await expect(
      checkAppWith("module.exports = withStorybook(config, { configPath: './ui' });", ["ui"]),
    ).resolves.toBeUndefined();
  });

  it("refuses a missing folder, naming the Metro config that names it", async () => {
    await expect(
      checkAppWith("module.exports = withStorybook(config, { configPath: './ui' });"),
    ).rejects.toThrow(/Or point configPath in metro\.config\.js[\s\S]*withStorybook\(config, \{/);
  });
});
