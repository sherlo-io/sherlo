import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layInstallerFiles, writeApp } from "./support/installerFiles";
import { removeRunLogFolder } from "./support/removeRunLogFolder";

const run = vi.hoisted(() => ({
  commands: [] as string[],
  failing: "" as string,
  layFiles: (_root: string, _env: NodeJS.ProcessEnv) => {},
  install: (_command: string, _root: string) => {},
  printed: "install failed: error line",
}));
const cwd = vi.hoisted(() => ({ path: "" }));

vi.mock("../../helpers/runShellCommand/executeCommand", () => ({
  default: async ({ command, projectRoot, env = {} }: Record<string, any>) => {
    run.commands.push(command);
    if (command.includes("create-storybook")) run.layFiles(projectRoot, env);
    if (run.failing && command.includes(run.failing)) {
      throw Object.assign(new Error("exit code 1"), { printed: run.printed });
    }
    if (!command.includes("create-storybook")) run.install(command, projectRoot);
    return "";
  },
}));
vi.mock("../../helpers/getCwd", () => ({ default: () => cwd.path }));
vi.mock("../../helpers/spinner", () => ({
  default: () => {
    const spinner = { start: () => spinner, stop: () => spinner };
    return spinner;
  },
}));

import storybook from "../../commands/init/steps/storybook";
import { STORYBOOK_VERSIONS } from "../../constants";
import { installStorybookOnDisk } from "../liveStorybookInstall";
import { liveWorkstation } from "../workstation";

const INSTALLER = "npx create-storybook@11.0.1 --type react_native --skip-install --yes";
const INSTALL = "npm i storybook@11.0.1";
const ASYNC_STORAGE = "@react-native-async-storage/async-storage";
let root = "";
let logFile: string | undefined;

const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const readJson = (file: string) => JSON.parse(read(file));
const install = (
  readRelease = async () => null as { version: string; iosMinimum: string } | null,
) =>
  installStorybookOnDisk(
    {
      installerCommand: INSTALLER,
      command: INSTALL,
      projectRoot: root,
      pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
    },
    readRelease,
  );

/**
 * Install on a fresh bare app that declares React Native at `declared`, with `installed` in its
 * node_modules; the dependencies package.json names after.
 */
async function installOnBareReactNative(
  declared: string,
  installed: string,
): Promise<Record<string, string>> {
  fs.rmSync(path.join(root, ".rnstorybook"), { recursive: true, force: true });
  writeApp(root, { name: "app", dependencies: { "react-native": declared } });
  fs.mkdirSync(path.join(root, "node_modules/react-native"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "node_modules/react-native/package.json"),
    JSON.stringify({ version: installed }),
  );
  await install();
  return readJson("package.json").dependencies;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-live-storybook-"));
  run.commands = [];
  run.failing = "";
  run.layFiles = layInstallerFiles;
  run.install = () => {};
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

// The run's log folder is made once and kept for the whole run, so it goes after the last test.
afterAll(() => {
  removeRunLogFolder(logFile);
});

describe("setup's Storybook install on disk", () => {
  it("runs the installer, trims what it added, names the packages at their versions, then installs once", async () => {
    writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } }, { expo: { name: "app" } });

    await install();

    expect(run.commands).toEqual([INSTALLER, INSTALL]);
    const packageJson = readJson("package.json");
    expect(packageJson.scripts).toBeUndefined();
    expect(packageJson.devDependencies).toBeUndefined();
    expect(packageJson.dependencies).toEqual({
      [ASYNC_STORAGE]: "3.2.1",
      "@storybook/react-native": "11.0.1",
      "@storybook/react-native-ui-lite": "11.0.1",
      expo: "~57.0.0",
      storybook: "11.0.1",
    });
    expect(read(".rnstorybook/main.ts")).not.toContain("addon-ondevice-actions");
    expect(read(".rnstorybook/main.ts")).toContain("addon-ondevice-controls");
    expect(readJson("app.json")).toEqual({ expo: { name: "app" } });
  });

  it("turns the lite mode on in the bundler config the installer wrote, and drops its extra packages", async () => {
    writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } });
    fs.writeFileSync(path.join(root, "metro.config.js"), "module.exports = config;\n");

    await install();

    expect(read("metro.config.js")).toBe(
      "module.exports = withStorybook(config, { liteMode: true });\n",
    );
    const packageJson = readJson("package.json");
    expect(Object.keys(packageJson.dependencies)).not.toContain("react-native-svg");
    expect(packageJson.imports).toBeUndefined();
  });

  it("leaves the bundler config as the installer wrote it on a bare app with Expo modules, and lite on the rest", async () => {
    const lite = "module.exports = withStorybook(config, { liteMode: true });\n";
    const installWith = async (dependencies: Record<string, string>, nativeName?: string) => {
      fs.rmSync(path.join(root, ".rnstorybook"), { recursive: true, force: true });
      fs.rmSync(path.join(root, "ios"), { recursive: true, force: true });
      writeApp(root, { name: "app", dependencies });
      fs.writeFileSync(path.join(root, "metro.config.js"), "module.exports = config;\n");
      if (nativeName) {
        fs.mkdirSync(path.join(root, "ios"));
        fs.writeFileSync(
          path.join(root, "ios/AppDelegate.swift"),
          `withModuleName: "${nativeName}"`,
        );
      }
      await install();
      return read("metro.config.js");
    };

    expect(await installWith({ expo: "~57.0.0" }, "AcmeShop")).toBe(
      "module.exports = withStorybook(config);\n",
    );
    expect(await installWith({ expo: "~57.0.0" }, "main")).toBe(lite);
    expect(await installWith({ expo: "~57.0.0" })).toBe(lite);
    expect(await installWith({ "react-native": "0.85.0" }, "AcmeShop")).toBe(lite);
  });

  it("trims what it finds when the installer wrote no main or index file", async () => {
    writeApp(root, { name: "app" });
    run.layFiles = () => {};

    await install();

    expect(fs.existsSync(path.join(root, ".rnstorybook"))).toBe(false);
    expect(readJson("package.json").dependencies.storybook).toBe("11.0.1");
  });

  it("trims the main file after passing over a folder named like it", async () => {
    writeApp(root, { name: "app" });
    run.layFiles = (projectRoot) => {
      layInstallerFiles(projectRoot);
      const main = path.join(projectRoot, ".rnstorybook/main.ts");
      fs.renameSync(main, path.join(projectRoot, ".rnstorybook/main.js"));
      fs.mkdirSync(main);
    };

    await install();

    expect(read(".rnstorybook/main.js")).not.toContain("addon-ondevice-actions");
    expect(read(".rnstorybook/main.js")).toContain("addon-ondevice-controls");
  });

  it("puts the lite UI in the index of an Expo app only", async () => {
    writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } });
    await install();
    expect(read(".rnstorybook/index.ts")).toContain("CustomUIComponent: LiteUI");

    fs.rmSync(path.join(root, ".rnstorybook"), { recursive: true });
    writeApp(root, { name: "app", dependencies: { "react-native": "0.85.0" } });
    await install();
    expect(read(".rnstorybook/index.ts")).not.toContain("LiteUI");
  });

  it("adds Expo's own animation packages from its bundled list, but not one the app has", async () => {
    writeApp(root, {
      name: "app",
      dependencies: { expo: "~57.0.0", "react-native-worklets": "0.1.0" },
    });
    fs.mkdirSync(path.join(root, "node_modules/expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules/expo/package.json"), "{}");
    fs.writeFileSync(
      path.join(root, "node_modules/expo/bundledNativeModules.json"),
      JSON.stringify({
        "react-native-reanimated": "~4.2.1",
        "react-native-safe-area-context": "~5.6.2",
        "react-native-worklets": "0.7.0",
      }),
    );

    await install();

    const { dependencies } = readJson("package.json");
    expect(dependencies["react-native-safe-area-context"]).toBe("~5.6.2");
    expect(dependencies["react-native-reanimated"]).toBe("~4.2.1");
    expect(dependencies["react-native-worklets"]).toBe("0.1.0");
  });

  it("adds pinned animation packages to a bare app on React Native below 0.87, and none on 0.87", async () => {
    expect(await installOnBareReactNative("0.85.0", "0.85.2")).toMatchObject({
      "react-native-reanimated": "4.3.4",
      "react-native-worklets": "0.8.3",
    });
    expect(await installOnBareReactNative("0.87.0", "0.87.1")).not.toHaveProperty(
      "react-native-reanimated",
    );
  });

  it("counts a release candidate of 0.87 as below 0.87, and adds none when the version is unreadable", async () => {
    expect(await installOnBareReactNative("0.87.0-rc.1", "0.87.0-rc.1")).toHaveProperty(
      "react-native-reanimated",
      "4.3.4",
    );
    expect(await installOnBareReactNative("0.88", "0.88")).not.toHaveProperty(
      "react-native-reanimated",
    );
  });

  it("finds the Expo and React Native packages hoisted above the app folder, as in a monorepo", async () => {
    const appFolder = path.join(root, "apps", "mobile");
    fs.mkdirSync(appFolder, { recursive: true });
    fs.mkdirSync(path.join(root, "node_modules/expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules/expo/package.json"), "{}");
    fs.writeFileSync(
      path.join(root, "node_modules/expo/bundledNativeModules.json"),
      JSON.stringify({ "react-native-reanimated": "~4.2.1" }),
    );
    const workspaceRoot = root;
    root = appFolder;
    writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } });

    await install();

    expect(readJson("package.json").dependencies["react-native-reanimated"]).toBe("~4.2.1");
    root = workspaceRoot;
  });

  it("keeps the cross-env, the storybook scripts and the datetimepicker plugin the app had before the installer", async () => {
    writeApp(
      root,
      {
        name: "app",
        scripts: { "storybook:ios": "own ios" },
        devDependencies: { "cross-env": "^6" },
      },
      { expo: { plugins: ["@react-native-community/datetimepicker"] } },
    );

    await install();

    const packageJson = readJson("package.json");
    expect(packageJson.scripts).toEqual({ "storybook:ios": "own ios" });
    expect(packageJson.devDependencies).toEqual({ "cross-env": "^6" });
    expect(readJson("app.json").expo.plugins).toEqual(["@react-native-community/datetimepicker"]);
  });

  it("a failed installer is step installer, writes nothing of setup, and never runs the install", async () => {
    writeApp(root, { name: "app" });
    run.failing = "create-storybook";

    const failure = await install().catch(
      (error: Error & { step: string; logFile: string; output: string }) => error,
    );
    logFile = (failure as { logFile: string }).logFile;

    expect(failure).toMatchObject({ step: "installer", output: run.printed });
    expect(run.commands).toEqual([INSTALLER]);
    expect(readJson("package.json")).toEqual({
      name: "app",
      scripts: { "storybook:ios": "cross-env x", "storybook:android": "y" },
      devDependencies: { "cross-env": "^7" },
      dependencies: {
        "@gorhom/bottom-sheet": "latest",
        "react-native-safe-area-context": "latest",
        "react-native-svg": "latest",
      },
      imports: { "#.storybook/preview": "./.rnstorybook/preview.tsx" },
    });
  });

  it("a failed install is step packages, with the files written", async () => {
    writeApp(root, { name: "app" });
    run.failing = INSTALL;

    const failure = await install().catch(
      (error: Error & { step: string; logFile: string }) => error,
    );
    logFile = (failure as { logFile: string }).logFile;

    expect(failure).toMatchObject({ step: "packages" });
    expect(readJson("package.json").dependencies.storybook).toBe("11.0.1");
    expect(fs.readFileSync((failure as { logFile: string }).logFile, "utf8")).toBe(
      `$ ${INSTALL}\n\n${run.printed}\n`,
    );
  });

  it("writes the esbuild answer into the pnpm settings before a pnpm install, and says so", async () => {
    writeApp(root, { name: "app" });
    const pnpmInstall = installStorybookOnDisk(
      {
        installerCommand: INSTALLER,
        command: "pnpm add storybook@11.0.1",
        projectRoot: root,
        pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
      },
      async () => null,
    );

    expect(await pnpmInstall).toEqual({ updatedPnpmSettings: true });
    expect(read("pnpm-workspace.yaml")).toContain("allowBuilds:\n");
    expect(read("pnpm-workspace.yaml")).toContain("esbuild: false");
  });

  it("leaves the pnpm settings alone for another package manager, and for an answer already there", async () => {
    writeApp(root, { name: "app" });
    expect(await install()).toEqual({ updatedPnpmSettings: false });
    expect(fs.existsSync(path.join(root, "pnpm-workspace.yaml"))).toBe(false);

    fs.rmSync(path.join(root, ".rnstorybook"), { recursive: true });
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "allowBuilds:\n  esbuild: true\n");
    const result = await installStorybookOnDisk(
      {
        installerCommand: INSTALLER,
        command: "pnpm add storybook@11.0.1",
        projectRoot: root,
        pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
      },
      async () => null,
    );
    expect(result).toEqual({ updatedPnpmSettings: false });
    expect(read("pnpm-workspace.yaml")).toBe("allowBuilds:\n  esbuild: true\n");
  });

  it("a bare app with no async-storage gets the pinned async-storage and reads no registry", async () => {
    writeApp(root, { name: "app", dependencies: { "react-native": "0.85.0" } });
    const reader = vi.fn(async () => ({ version: "9.9.9", iosMinimum: "13.0" }));

    await install(reader);

    expect(reader).not.toHaveBeenCalled();
    expect(readJson("package.json").dependencies[ASYNC_STORAGE]).toBe("3.2.1");
    expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage");
  });

  it("a bare app with its own async-storage keeps its line and gets no pin", async () => {
    writeApp(root, {
      name: "app",
      dependencies: { "react-native": "0.85.0", [ASYNC_STORAGE]: "^2.0.0" },
    });
    const reader = vi.fn(async () => ({ version: "9.9.9", iosMinimum: "13.0" }));

    await install(reader);

    expect(reader).not.toHaveBeenCalled();
    expect(readJson("package.json").dependencies[ASYNC_STORAGE]).toBe("^2.0.0");
    expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage");
  });

  it("the live workstation's install asks the workstation's own reader for the Expo SDK's async-storage release", async () => {
    writeApp(root, { name: "app", dependencies: { expo: "~57.0.0" } });
    fs.mkdirSync(path.join(root, "node_modules/expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules/expo/package.json"), "{}");
    fs.writeFileSync(
      path.join(root, "node_modules/expo/bundledNativeModules.json"),
      JSON.stringify({ [ASYNC_STORAGE]: "2.5.0" }),
    );
    const reader = vi
      .spyOn(liveWorkstation, "readAsyncStorageRelease")
      .mockResolvedValue({ version: "2.5.0", iosMinimum: "15.0" });

    await liveWorkstation.installStorybook({
      installerCommand: INSTALLER,
      command: INSTALL,
      projectRoot: root,
      pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
    });

    expect(reader).toHaveBeenCalledWith("2.5.0");
    expect(readJson("package.json").dependencies[ASYNC_STORAGE]).toBe("2.5.0");
    reader.mockRestore();
  });

  it("the installer runs on Yarn 1 with its skip-install option and finds the renderer", async () => {
    writeApp(root, { name: "app" });
    // With its install skipped, create-storybook downloads the renderer from the registry `yarn
    // config get registry` prints. Yarn 1 under a forced color (any FORCE_COLOR but "0", and the
    // shell runner forces it unless told) starts that line with escape codes the URL cannot parse.
    run.layFiles = (projectRoot, { FORCE_COLOR = "true" }) => {
      const colored = FORCE_COLOR === "" || parseInt(FORCE_COLOR, 10) !== 0;
      const registry = `${colored ? "\u001b[2K\u001b[1G" : ""}https://registry.yarnpkg.com\n`;
      const tarball = `${registry.trim()}/@storybook/react-native/-/react-native-11.0.1.tgz`;
      if (!URL.canParse(tarball)) throw new TypeError(`Failed to parse URL from ${tarball}`);
      layInstallerFiles(projectRoot);
    };

    await installStorybookOnDisk(
      {
        installerCommand: INSTALLER,
        command: "yarn add storybook@11.0.1",
        projectRoot: root,
        pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
      },
      async () => null,
    );

    expect(INSTALLER).toContain("--skip-install");
    expect(run.commands).toEqual([INSTALLER, "yarn add storybook@11.0.1"]);
    expect(read(".rnstorybook/main.ts")).toContain("addon-ondevice-controls");
  });

  it("npm installs the Storybook pins exact", async () => {
    cwd.path = root;
    writeApp(root, { name: "app", dependencies: { "react-native": "0.85.0" } });
    fs.writeFileSync(path.join(root, "package-lock.json"), "{}");
    // npm saves a version it is handed with a caret, unless told to keep it exact.
    run.install = (command, projectRoot) => {
      if (!command.startsWith("npm i ") || command.includes("--save-exact")) return;
      const packageJson = JSON.parse(read("package.json"));
      for (const [, name, version] of command.matchAll(/ (\S+)@(\d\S*)/g)) {
        packageJson.dependencies[name] = `^${version}`;
      }
      fs.writeFileSync(path.join(projectRoot, "package.json"), JSON.stringify(packageJson));
    };
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const reader = vi.spyOn(liveWorkstation, "readAsyncStorageRelease").mockResolvedValue(null);

    await storybook({ hasStorybook: false });
    log.mockRestore();
    reader.mockRestore();

    expect(readJson("package.json").dependencies).toMatchObject(STORYBOOK_VERSIONS);
  });
});
