import fs from "fs";
import path from "path";
import os from "os";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "sherlo-metro-state-"));
});

afterEach(async () => {
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

vi.mock("../../../../helpers/getCwd", () => ({ default: vi.fn() }));

async function setupTest(filename: string, content: string) {
  const filePath = path.join(tmpDir, filename);
  await fs.promises.writeFile(filePath, content, "utf-8");

  const { default: getCwd } = await import("../../../../helpers/getCwd");
  vi.mocked(getCwd).mockReturnValue(tmpDir);

  return filePath;
}

describe("readMetroConfigState", () => {
  it("detects alreadyWrapped when @sherlo/react-native-storybook/metro/withStorybook require is present", async () => {
    await setupTest(
      "metro.config.js",
      `const withStorybook = require('@sherlo/react-native-storybook/metro/withStorybook');
module.exports = withStorybook(config);`,
    );

    const { default: readMetroConfigState } = await import("../readMetroConfigState");
    const state = await readMetroConfigState();

    expect(state.alreadyWrapped).toBe(true);
    expect(state.path).not.toBeNull();
  });

  it("Storybook's own withStorybook is not Sherlo's wiring", async () => {
    await setupTest(
      "metro.config.js",
      `const withStorybook = require('@storybook/react-native/metro/withStorybook');
module.exports = withStorybook(config);`,
    );

    const { default: readMetroConfigState } = await import("../readMetroConfigState");
    const state = await readMetroConfigState();

    expect(state.alreadyWrapped).toBe(false);
  });

  it("a comment naming Sherlo's package is not Sherlo's wiring", async () => {
    await setupTest(
      "metro.config.js",
      `// TODO: switch to @sherlo/react-native-storybook/metro/withStorybook
const { getDefaultConfig } = require('expo/metro-config');
module.exports = getDefaultConfig(__dirname);`,
    );

    const { default: readMetroConfigState } = await import("../readMetroConfigState");
    const state = await readMetroConfigState();

    expect(state.alreadyWrapped).toBe(false);
  });

  it("returns path:null when no metro config file found", async () => {
    const { default: getCwd } = await import("../../../../helpers/getCwd");
    vi.mocked(getCwd).mockReturnValue(tmpDir);

    const { default: readMetroConfigState } = await import("../readMetroConfigState");
    const state = await readMetroConfigState();

    expect(state.path).toBeNull();
    expect(state.content).toBeNull();
    expect(state.alreadyWrapped).toBe(false);
  });
});

describe("the folder Storybook runs from is the Metro config's configPath", () => {
  async function folderOf(metroConfig: string | null): Promise<string | null> {
    if (metroConfig !== null) await setupTest("metro.config.js", metroConfig);
    else {
      const { default: getCwd } = await import("../../../../helpers/getCwd");
      vi.mocked(getCwd).mockReturnValue(tmpDir);
    }
    const { default: storybookFolder } = await import("../../steps/storybookFolder");
    return storybookFolder();
  }

  it("is the folder the config names as configPath, against the app folder", async () => {
    expect(
      await folderOf("module.exports = withStorybook(config, { configPath: 'custom/storybook' });"),
    ).toBe(path.join("custom", "storybook"));
  });

  it("is the default folder the app has when the config names none", async () => {
    await fs.promises.mkdir(path.join(tmpDir, ".storybook"));
    expect(await folderOf("module.exports = withStorybook(config);")).toBe(".storybook");
  });

  it("is the default folder the app has when there is no Metro config", async () => {
    await fs.promises.mkdir(path.join(tmpDir, ".rnstorybook"));
    expect(await folderOf(null)).toBe(".rnstorybook");
  });
});
