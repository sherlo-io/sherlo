/**
 * SETUP'S STORYBOOK INSTALL, ON DISK.
 *
 * `npx`, `npm`, `yarn` and `pnpm` are one shell script here: it notes every call, and as the
 * installer it lays the files create-storybook writes over the app. The app folder is real.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { storybook } from "../../commands/init/steps";
import { STORYBOOK_VERSIONS } from "../../constants";
import {
  installStorybookOnDisk,
  withDependencies,
  withEsbuildBuildAnswer,
  withLiteMode,
  withLiteUi,
  withoutActionsAddon,
  withoutAsyncStorage,
  withoutDatetimepickerPlugin,
  withoutInstallerExtras,
} from "..";
import { INSTALLER_INDEX, layInstallerFiles, writeApp } from "./support/installerFiles";
import { removeRunLogFolder } from "./support/removeRunLogFolder";

const INSTALLER = "npx create-storybook@11.0.1 --type react_native --skip-install --yes";
const INSTALL = "npm i storybook@11.0.1";
const PNPM_INSTALL = "pnpm add storybook@11.0.1";
const ASYNC_STORAGE = "@react-native-async-storage/async-storage";

// One script file for the whole test file: macOS checks every new program file the first time it
// starts, which takes longer than the start itself.
const scriptFolder = fs.mkdtempSync(path.join(os.tmpdir(), "package-managers-"));
const scriptFile = path.join(scriptFolder, "tool.sh");
fs.writeFileSync(
  scriptFile,
  [
    "#!/bin/sh",
    "name=${0##*/}",
    'printf \'%s\\n\' "$name $*" >> "$FAKE_TOOLS/log"',
    'printf \'%s\' "$FORCE_COLOR" > "$FAKE_TOOLS/color-$name"',
    '. "$FAKE_TOOLS/answers.sh"',
    "",
  ].join("\n"),
  { mode: 0o755 },
);
afterAll(() => fs.rmSync(scriptFolder, { recursive: true, force: true }));

/** The installer lays its files; every other call succeeds and does nothing. */
const INSTALLS = 'case "$*" in *create-storybook*) cp -R "$FAKE_TOOLS/lays/." . ;; esac';

let world: OutsideWorld;
let tools: string;
let root: string;
let logFile: string | undefined;

beforeEach(async () => {
  world = await openOutsideWorld();
  tools = path.join(world.root, "package-managers");
  fs.mkdirSync(tools);
  for (const tool of ["npx", "npm", "yarn", "pnpm"]) {
    fs.symlinkSync(scriptFile, path.join(tools, tool));
  }
  process.env.FAKE_TOOLS = tools;
  process.env.PATH = `${tools}${path.delimiter}${process.env.PATH}`;
  answers(INSTALLS);
  root = world.project();
});

afterEach(() => world.close());

// The run's log folder is made once and kept for the whole run, so it goes after the last test.
afterAll(() => removeRunLogFolder(logFile));

function answers(shell: string): void {
  fs.writeFileSync(path.join(tools, "answers.sh"), `${shell}\n`);
}

const calls = () => {
  const log = path.join(tools, "log");
  return fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n") : [];
};
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
const readJson = (file: string) => JSON.parse(read(file));
const put = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
};

/** A fresh app in the project folder. */
function app(
  packageJson: Record<string, unknown>,
  appJson?: Record<string, unknown>,
  files: Record<string, string> = {},
): void {
  for (const left of [".rnstorybook", "ios", "metro.config.js", "pnpm-workspace.yaml"]) {
    fs.rmSync(path.join(root, left), { recursive: true, force: true });
  }
  writeApp(root, packageJson, appJson);
  for (const [file, content] of Object.entries(files)) put(file, content);
}

/** Makes ready what the installer will write over the app as it stands. */
function stageInstaller(): void {
  const staged = path.join(tools, "lays");
  fs.rmSync(staged, { recursive: true, force: true });
  fs.mkdirSync(staged);
  for (const file of ["package.json", "app.json", "metro.config.js"]) {
    if (fs.existsSync(path.join(root, file))) {
      fs.copyFileSync(path.join(root, file), path.join(staged, file));
    }
  }
  layInstallerFiles(staged);
}

/** No release of async-storage is read, unless the case gives one. */
function install(
  command = INSTALL,
  readRelease = async (_version: string) => null as { version: string; iosMinimum: string } | null,
) {
  stageInstaller();
  return installStorybookOnDisk(
    {
      installerCommand: INSTALLER,
      command,
      projectRoot: root,
      pnpmSettingsFile: path.join(root, "pnpm-workspace.yaml"),
    },
    readRelease,
  );
}

it("the installer runs in order and what it added is trimmed", async () => {
  app({ name: "app", dependencies: { expo: "~57.0.0" } }, { expo: { name: "app" } });

  await install();

  expect(calls()).toEqual([INSTALLER, INSTALL]);
  // Yarn 1 prints the registry's address with escape codes under a forced color, which the
  // installer cannot read.
  expect(fs.readFileSync(path.join(tools, "color-npx"), "utf8")).toBe("0");
  const packageJson = readJson("package.json");
  expect(packageJson.scripts).toBeUndefined();
  expect(packageJson.devDependencies).toBeUndefined();
  expect(packageJson.imports).toBeUndefined();
  expect(packageJson.dependencies).toEqual({
    [ASYNC_STORAGE]: "3.2.1",
    "@storybook/react-native": "11.0.1",
    "@storybook/react-native-ui-lite": "11.0.1",
    expo: "~57.0.0",
    storybook: "11.0.1",
  });
  expect(read(".rnstorybook/main.ts")).not.toContain("addon-ondevice-actions");
  expect(read(".rnstorybook/main.ts")).toContain("addon-ondevice-controls");
  expect(read(".rnstorybook/index.ts")).toContain("CustomUIComponent: LiteUI");
  expect(readJson("app.json")).toEqual({ expo: { name: "app" } });

  // Setup's own step on an npm app: npm saves a caret unless told to keep the version exact.
  app({ name: "app", dependencies: { "react-native": "0.85.0" } }, undefined, {
    "package-lock.json": "{}",
  });
  fs.rmSync(path.join(tools, "log"));
  stageInstaller();
  vi.spyOn(console, "log").mockImplementation(() => {});

  await storybook({ hasStorybook: false });

  const added = calls().at(-1);
  expect(added).toContain("storybook@11.0.1");
  expect(added).toContain("--save-exact");
  expect(readJson("package.json").dependencies).toMatchObject(STORYBOOK_VERSIONS);
  expect(read(".rnstorybook/index.ts")).not.toContain("LiteUI");
});

it("a failed step is named and nothing after it runs", async () => {
  app({ name: "app" });
  answers('case "$*" in *create-storybook*) echo "install failed: error line"; exit 1 ;; esac');
  const before = read("package.json");

  const installerFailure = await install().catch((error) => error);
  logFile = installerFailure.logFile;

  expect(installerFailure).toMatchObject({
    step: "installer",
    output: "install failed: error line",
  });
  expect(calls()).toEqual([INSTALLER]);
  expect(read("package.json")).toBe(before);

  fs.rmSync(path.join(tools, "log"));
  answers(`${INSTALLS}\ncase "$*" in "i "*) echo "no such version"; exit 1 ;; esac`);

  const packagesFailure = await install().catch((error) => error);
  logFile = packagesFailure.logFile;

  expect(packagesFailure).toMatchObject({ step: "packages" });
  expect(readJson("package.json").dependencies.storybook).toBe("11.0.1");
  expect(read(".rnstorybook/main.ts")).not.toContain("addon-ondevice-actions");
  expect(fs.readFileSync(packagesFailure.logFile, "utf8")).toBe(
    `$ ${INSTALL}\n\nno such version\n`,
  );
});

it("a monorepo keeps the user's own dependencies", async () => {
  put("node_modules/expo/package.json", "{}");
  put(
    "node_modules/expo/bundledNativeModules.json",
    JSON.stringify({
      "react-native-reanimated": "~4.2.1",
      "react-native-safe-area-context": "~5.6.2",
      "react-native-worklets": "0.7.0",
    }),
  );
  root = path.join(root, "apps", "mobile");
  fs.mkdirSync(root, { recursive: true });
  app(
    {
      name: "app",
      scripts: { "storybook:ios": "own ios" },
      devDependencies: { "cross-env": "^6" },
      dependencies: { expo: "~57.0.0", [ASYNC_STORAGE]: "^2.0.0" },
    },
    { expo: { plugins: ["@react-native-community/datetimepicker"] } },
  );

  await install();

  const packageJson = readJson("package.json");
  expect(packageJson.scripts).toEqual({ "storybook:ios": "own ios" });
  expect(packageJson.devDependencies).toEqual({ "cross-env": "^6" });
  expect(packageJson.dependencies).toEqual({
    [ASYNC_STORAGE]: "^2.0.0",
    "@storybook/react-native": "11.0.1",
    "@storybook/react-native-ui-lite": "11.0.1",
    expo: "~57.0.0",
    "react-native-reanimated": "~4.2.1",
    "react-native-safe-area-context": "~5.6.2",
    "react-native-worklets": "0.7.0",
    storybook: "11.0.1",
  });
  expect(readJson("app.json").expo.plugins).toEqual(["@react-native-community/datetimepicker"]);
  expect(read(".rnstorybook/index.ts")).toContain("AsyncStorage");
});

it("animation packages follow the React Native version", async () => {
  const pinned = { "react-native-reanimated": "4.3.4", "react-native-worklets": "0.8.3" };
  const rows: [installed: string, animation: Record<string, string>][] = [
    ["0.85.2", pinned],
    ["0.87.0-rc.1", pinned],
    ["0.87.1", {}],
    // Not a version that can be read.
    ["0.88", {}],
  ];
  const animationIn = (dependencies: Record<string, string>) =>
    Object.fromEntries(Object.entries(dependencies).filter(([name]) => name in pinned));

  for (const [installed, animation] of rows) {
    app({ name: "app", dependencies: { "react-native": installed } }, undefined, {
      "node_modules/react-native/package.json": JSON.stringify({ version: installed }),
    });
    const releaseReads: string[] = [];

    await install(INSTALL, async (version) => {
      releaseReads.push(version);
      return null;
    });

    const { dependencies } = readJson("package.json");
    expect(animationIn(dependencies), installed).toEqual(animation);
    // A bare app gets the async-storage Sherlo tested, with no registry read.
    expect(dependencies[ASYNC_STORAGE], installed).toBe("3.2.1");
    expect(releaseReads, installed).toEqual([]);
  }

  // An Expo app gets the versions of Expo's own list, and none it has already.
  app({ name: "app", dependencies: { expo: "~57.0.0", "react-native-worklets": "0.1.0" } });
  put("node_modules/expo/package.json", "{}");
  put(
    "node_modules/expo/bundledNativeModules.json",
    JSON.stringify({ "react-native-reanimated": "~4.2.1", "react-native-worklets": "0.7.0" }),
  );

  await install();

  expect(animationIn(readJson("package.json").dependencies)).toEqual({
    "react-native-reanimated": "~4.2.1",
    "react-native-worklets": "0.1.0",
  });
});

it("an Expo app gets its SDK's async-storage only when that release runs on iOS 15", async () => {
  put("node_modules/expo/package.json", "{}");
  put("node_modules/expo/bundledNativeModules.json", `{ "${ASYNC_STORAGE}": "~2.5.0" }`);

  for (const [iosMinimum, added] of [
    ["15.0", "~2.5.0"],
    ["13.4", undefined],
  ] as const) {
    app({ name: "app", dependencies: { expo: "~57.0.0" } });
    const releaseReads: string[] = [];

    await install(INSTALL, async (version) => {
      releaseReads.push(version);
      return { version, iosMinimum };
    });

    expect(releaseReads, iosMinimum).toEqual(["2.5.0"]);
    expect(readJson("package.json").dependencies[ASYNC_STORAGE], iosMinimum).toBe(added);
    expect(read(".rnstorybook/index.ts").includes("AsyncStorage"), iosMinimum).toBe(!!added);
  }
});

it("pnpm's build question is answered and lite mode is on", async () => {
  const seenByPnpm = path.join(tools, "settings-at-install");
  answers(
    `${INSTALLS}\ncase "$name $1" in "pnpm add") cp pnpm-workspace.yaml "${seenByPnpm}" ;; esac`,
  );
  app({ name: "app" });

  expect(await install(PNPM_INSTALL)).toEqual({ updatedPnpmSettings: true });

  // The answer is there when pnpm starts.
  expect(fs.readFileSync(seenByPnpm, "utf8")).toContain("allowBuilds:\n");
  expect(read("pnpm-workspace.yaml")).toContain("esbuild: false");

  const answered = "allowBuilds:\n  esbuild: true\n";
  app({ name: "app" }, undefined, { "pnpm-workspace.yaml": answered });
  expect(await install(PNPM_INSTALL)).toEqual({ updatedPnpmSettings: false });
  expect(read("pnpm-workspace.yaml")).toBe(answered);

  app({ name: "app" });
  expect(await install()).toEqual({ updatedPnpmSettings: false });
  expect(fs.existsSync(path.join(root, "pnpm-workspace.yaml"))).toBe(false);

  const lite = "module.exports = withStorybook(config, { liteMode: true });\n";
  const plain = "module.exports = withStorybook(config);\n";
  const expo = { expo: "~57.0.0" };
  const rows: [Record<string, string>, nativeName: string | null, config: string][] = [
    // A bare app with Expo modules opens its own name: its config stays as the installer wrote it.
    [expo, "AcmeShop", plain],
    [expo, "main", lite],
    [expo, null, lite],
    [{ "react-native": "0.85.0" }, "AcmeShop", lite],
  ];
  for (const [dependencies, nativeName, config] of rows) {
    app({ name: "app", dependencies }, undefined, {
      "metro.config.js": "module.exports = config;\n",
      ...(nativeName && { "ios/AppDelegate.swift": `withModuleName: "${nativeName}"` }),
    });

    await install();

    expect(read("metro.config.js"), `${Object.keys(dependencies)} ${nativeName}`).toBe(config);
    expect(readJson("package.json").dependencies).not.toHaveProperty("react-native-svg");
  }
});

it("trimming keeps what the app already had", () => {
  const picker = "@react-native-community/datetimepicker";
  const preview = { "#.storybook/preview": "./.rnstorybook/preview.tsx" };
  const installed = {
    scripts: { start: "expo start", "storybook:ios": "x", "storybook:android": "y" },
    devDependencies: { "cross-env": "1" },
    dependencies: {
      "@gorhom/bottom-sheet": "latest",
      [picker]: "latest",
      "@react-native-community/slider": "latest",
      [ASYNC_STORAGE]: "2.2.0",
      "@storybook/react-native": "11.0.1",
      "cross-env": "1",
      expo: "57",
      "react-dom": "latest",
      "react-native-gesture-handler": "latest",
      "react-native-reanimated": "latest",
      "react-native-safe-area-context": "latest",
      "react-native-svg": "latest",
      "react-native-worklets": "latest",
    },
    imports: preview,
  };
  const own = {
    scripts: { "storybook:android": "own" },
    devDependencies: { "cross-env": "6" },
    dependencies: {
      [ASYNC_STORAGE]: "1.0.0",
      "react-dom": "19.2.0",
      "react-native-reanimated": "4.2.1",
      "react-native-safe-area-context": "~5.6.0",
    },
    imports: preview,
  };
  const withAdded = withDependencies(
    { name: "app", dependencies: { zod: "1" }, devDependencies: { storybook: "10", jest: "29" } },
    { storybook: "11.0.1", a: "2" },
  );
  const untouched = { expo: { plugins: ["expo-router"] } };
  const lite = withLiteUi(INSTALLER_INDEX);

  const rows: [what: string, actual: unknown, expected: unknown][] = [
    [
      "the actions addon on its own line",
      withoutActionsAddon(
        "addons: [\n    '@storybook/addon-ondevice-actions',\n    '@storybook/addon-ondevice-controls',\n  ]",
      ),
      "addons: [\n    '@storybook/addon-ondevice-controls',\n  ]",
    ],
    [
      "the actions addon in a list",
      withoutActionsAddon("addons: ['a', '@storybook/addon-ondevice-actions']"),
      "addons: ['a']",
    ],
    [
      "what the installer added",
      withoutInstallerExtras(installed, {}),
      {
        scripts: { start: "expo start" },
        dependencies: { "@storybook/react-native": "11.0.1", expo: "57" },
      },
    ],
    [
      "what the app had before the installer",
      withoutInstallerExtras(installed, own),
      {
        scripts: { start: "expo start", "storybook:android": "own" },
        devDependencies: { "cross-env": "6" },
        dependencies: {
          ...own.dependencies,
          "@storybook/react-native": "11.0.1",
          expo: "57",
        },
        imports: preview,
      },
    ],
    [
      "the app's own import beside the installer's",
      withoutInstallerExtras(
        { imports: { ...preview, "#own": "y" } },
        { imports: { "#own": "y" } },
      ),
      { imports: { "#own": "y" } },
    ],
    [
      "a package file with nothing to trim",
      withoutInstallerExtras({ name: "a", scripts: {} }, {}),
      { name: "a", scripts: {} },
    ],
    [
      "the dependency list, sorted",
      Object.keys(withAdded.dependencies!),
      ["a", "storybook", "zod"],
    ],
    ["a package moved out of devDependencies", withAdded.devDependencies, { jest: "29" }],
    ["the other keys", Object.keys(withAdded), ["name", "dependencies", "devDependencies"]],
    [
      "the picker plugin with options",
      withoutDatetimepickerPlugin({ expo: { plugins: [[picker, {}], "expo-router"] } }, {}),
      untouched,
    ],
    [
      "the picker plugin alone",
      withoutDatetimepickerPlugin({ expo: { plugins: [picker] } }, {}),
      { expo: {} },
    ],
    [
      "the app's own picker plugin",
      withoutDatetimepickerPlugin({ expo: { plugins: [picker] } }, { expo: { plugins: [picker] } }),
      { expo: { plugins: [picker] } },
    ],
    ["an app file without the picker", withoutDatetimepickerPlugin(untouched, {}), untouched],
    ["an app file without expo", withoutDatetimepickerPlugin({}, {}), {}],
    [
      "lite mode around a call",
      withLiteMode("withStorybook(mergeConfig(getDefaultConfig(a), config));"),
      "withStorybook(mergeConfig(getDefaultConfig(a), config), { liteMode: true });",
    ],
    [
      "lite mode among options",
      withLiteMode("withStorybook(config, { enabled: true })"),
      "withStorybook(config, { liteMode: true, enabled: true })",
    ],
    [
      "lite mode switched off",
      withLiteMode("withStorybook(config, { liteMode: false })"),
      "withStorybook(config, { liteMode: true })",
    ],
    [
      "an import of the wrapper alone",
      withLiteMode("const { withStorybook } = require('x/withStorybook');"),
      "const { withStorybook } = require('x/withStorybook');",
    ],
    ["an unclosed call", withLiteMode("withStorybook(config"), "withStorybook(config"],
    [
      "the lite UI import",
      lite,
      expect.stringContaining(
        "async-storage';\nimport { LiteUI } from '@storybook/react-native-ui-lite';",
      ),
    ],
    [
      "the lite UI option",
      lite,
      expect.stringContaining("  shouldPersistSelection: true,\n  CustomUIComponent: LiteUI,\n});"),
    ],
    ["the lite UI twice", withLiteUi(lite), lite],
    [
      "the lite UI with no imports and no trailing comma",
      withLiteUi("getStorybookUI({\n  a: 1\n});\n"),
      "import { LiteUI } from '@storybook/react-native-ui-lite';\ngetStorybookUI({\n  a: 1,\n  CustomUIComponent: LiteUI,\n});\n",
    ],
    [
      "the lite UI with no options",
      withLiteUi("export default 1;\n"),
      "import { LiteUI } from '@storybook/react-native-ui-lite';\nexport default 1;\n",
    ],
    [
      "the storage block and its import",
      withoutAsyncStorage(INSTALLER_INDEX),
      expect.not.stringMatching(/AsyncStorage|storage:|shouldPersistSelection: true/),
    ],
    [
      "the remembered selection, when the index names none",
      withoutAsyncStorage(
        "getStorybookUI({\n  storage: {\n    getItem: AsyncStorage.getItem,\n  },\n  a: 1,\n});\n",
      ),
      "getStorybookUI({\n  shouldPersistSelection: false,\n  a: 1,\n});\n",
    ],
    [
      "no pnpm settings",
      withEsbuildBuildAnswer(null),
      expect.stringMatching(/^allowBuilds:\n[\s\S]* {2}esbuild: false\n$/),
    ],
    [
      "empty pnpm settings",
      withEsbuildBuildAnswer("  \n"),
      expect.stringMatching(/^allowBuilds:\n/),
    ],
    [
      "other answers under allowBuilds",
      withEsbuildBuildAnswer("catalog:\n  esbuild: ^0.25.0\nallowBuilds:\n  sharp: true\n"),
      expect.stringMatching(
        /^catalog:\n {2}esbuild: \^0\.25\.0\nallowBuilds:\n[\s\S]*esbuild: false\n {2}sharp: true\n$/,
      ),
    ],
    [
      "other pnpm settings only",
      withEsbuildBuildAnswer("packages:\n  - app"),
      expect.stringMatching(/^packages:\n {2}- app\n\nallowBuilds:\n[\s\S]*esbuild: false\n$/),
    ],
    ["an answer already there", withEsbuildBuildAnswer("allowBuilds:\n  esbuild: true\n"), null],
  ];

  for (const [what, actual, expected] of rows) expect(actual, what).toEqual(expected);
});
