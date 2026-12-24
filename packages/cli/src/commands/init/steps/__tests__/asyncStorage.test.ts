import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layInstallerFiles, writeApp } from "../../../../seams/__tests__/support/installerFiles";

const run = vi.hoisted(() => ({ commands: [] as string[] }));

// Storybook's installer, which lays its files; and the package manager, which does nothing.
vi.mock("../../../../helpers/runShellCommand/executeCommand", () => ({
  default: async ({ command, projectRoot }: { command: string; projectRoot: string }) => {
    run.commands.push(command);
    if (command.includes("create-storybook")) layInstallerFiles(projectRoot);
    return "";
  },
}));

import { ASYNC_STORAGE_PACKAGE } from "../../../../seams/storybookTrim";
import { installStorybookOnDisk } from "../../../../seams/liveStorybookInstall";

let root = "";
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const dependencies = (): Record<string, string> => JSON.parse(read("package.json")).dependencies;
/** An Expo app that declares its own async-storage, at a version no release has. */
const appWithOwnAsyncStorage = {
  name: "app",
  dependencies: { [ASYNC_STORAGE_PACKAGE]: "~1.2.3-custom", expo: "~57.0.0" },
};

function install(release: { version: string; iosMinimum: string } | null) {
  return installStorybookOnDisk(
    {
      installerCommand: "npx create-storybook@11.0.1",
      command: "npm i storybook@11.0.1",
      projectRoot: root,
      pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
    },
    async () => release,
  );
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-async-storage-"));
  run.commands = [];
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

/** An Expo app whose installed SDK bundles async-storage at 2.2.0. */
function writeExpoApp() {
  writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } });
  fs.mkdirSync(path.join(root, "node_modules/expo"), { recursive: true });
  fs.writeFileSync(path.join(root, "node_modules/expo/package.json"), "{}");
  fs.writeFileSync(
    path.join(root, "node_modules/expo/bundledNativeModules.json"),
    JSON.stringify({ [ASYNC_STORAGE_PACKAGE]: "2.2.0" }),
  );
}

/** WHETHER SETUP ADDS ASYNC-STORAGE: a bare app always, an Expo app only on a release declaring iOS 15 or higher. */
describe("whether setup adds async-storage", () => {
  it("an Expo app gets its SDK pick only when that release declares iOS 15 or higher", async () => {
    writeExpoApp();
    await install({ version: "2.2.0", iosMinimum: "15.0" });
    expect(dependencies()[ASYNC_STORAGE_PACKAGE]).toBe("2.2.0");
    expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage.getItem");

    fs.rmSync(path.join(root, ".rnstorybook"), { recursive: true });
    writeExpoApp();
    await install({ version: "2.2.0", iosMinimum: "13.4" });
    expect(dependencies()).not.toHaveProperty(ASYNC_STORAGE_PACKAGE);
  });

  it("an Expo app without it loses the AsyncStorage import and storage from the index, with shouldPersistSelection false", async () => {
    writeExpoApp();

    await install({ version: "2.2.0", iosMinimum: "13.4" });

    const index = read(".rnstorybook/index.ts");
    expect(index).not.toContain("AsyncStorage");
    expect(index).not.toContain("storage:");
    expect(index).toContain("shouldPersistSelection: false");
  });

  it("an unreadable iOS minimum skips async-storage and the run goes on", async () => {
    writeExpoApp();

    await install(null);

    expect(dependencies()).not.toHaveProperty(ASYNC_STORAGE_PACKAGE);
    expect(dependencies().storybook).toBe("11.0.1");
    expect(run.commands).toHaveLength(2);
  });

  it("an app that declares async-storage keeps its line byte for byte and gets no expo install over it", async () => {
    writeApp(root, appWithOwnAsyncStorage);

    await install({ version: "3.0.2", iosMinimum: "15.0" });

    expect(read("package.json")).toContain(`"${ASYNC_STORAGE_PACKAGE}": "~1.2.3-custom"`);
    expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage.getItem");
    expect(run.commands.filter((command) => command.includes("expo install"))).toEqual([]);
  });

  it("an app that declares async-storage still gets the animation packages its Expo picks", async () => {
    writeApp(root, appWithOwnAsyncStorage);
    fs.mkdirSync(path.join(root, "node_modules/expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules/expo/package.json"), "{}");
    fs.writeFileSync(
      path.join(root, "node_modules/expo/bundledNativeModules.json"),
      JSON.stringify({
        [ASYNC_STORAGE_PACKAGE]: "2.2.0",
        "react-native-reanimated": "~4.2.1",
        "react-native-worklets": "0.7.0",
      }),
    );

    await install({ version: "2.2.0", iosMinimum: "15.0" });

    expect(dependencies()).toMatchObject({
      [ASYNC_STORAGE_PACKAGE]: "~1.2.3-custom",
      "react-native-reanimated": "~4.2.1",
      "react-native-worklets": "0.7.0",
    });
  });
});
