/**
 * The JS bundle a test makes for each platform: what the bundler is asked, which projects and
 * bundles are refused, and what a failure says.
 */
import type { Platform } from "@sherlo/api-types";
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../__tests__/outsideWorld/project";
import { BUNDLER_SETUP_ERROR_MARKERS } from "../../../constants";
import { buildBundles } from "..";

const {
  unknownSherloBuildMessage,
} = require("../../../../../react-native-storybook/metro/sherloBuild.js");
const {
  NO_APP_ENTRY_MESSAGE,
} = require("../../../../../react-native-storybook/metro/launchTimeEntry.js");

const PLAIN_BUNDLE = 'var __DEV__=false;\nconsole.log("the app");\n';
const HERMES_HEADER = Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f]);
const SETUP_LINE =
  "The bundler stopped because of a setup problem. Its message above says what to fix.";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

it("a Hermes, RAM or empty bundle is refused", async () => {
  const table: [string, string | Buffer, string][] = [
    ["Hermes bytecode", HERMES_HEADER, "Hermes bytecode (.hbc) bundle detected."],
    ["a RAM bundle", "__jac_modules = [];\n", "RAM/indexed bundle format detected."],
    ["an unbundle", "require.unbundle(1);\n", "RAM/indexed bundle format detected."],
    ["an empty file", "", "Bundle file is empty: "],
  ];

  for (const [situation, content, refusal] of table) {
    bundlerMakes(content);

    const run = await bundle(world.project({}));

    expect(run.exitCode, situation).toBe(1);
    expect(run.output, situation).toContain(refusal);
  }
});

it("a React Native or Expo SDK below the oldest supported one is refused", async () => {
  const reactNative = (version: string): ProjectFiles => ({
    "node_modules/react-native/package.json": { name: "react-native", version },
  });
  const expoSdkInAppJson = (sdkVersion: string): ProjectFiles => ({
    "app.json": { expo: { sdkVersion } },
  });
  const expoDependency = (range: string): ProjectFiles => ({
    "package.json": { name: "my-app", main: "index.js", dependencies: { expo: range } },
  });
  const table: [string, ProjectFiles, string | null][] = [
    ["React Native 0.70", reactNative("0.70.9"), "React Native 0.70.9 is below"],
    ["React Native 0.71.0", reactNative("0.71.0"), null],
    ["an unknown React Native", {}, null],
    ["Expo SDK 49 in app.json", expoSdkInAppJson("49.0.0"), "Expo SDK 49 is below"],
    ["Expo SDK 49 as a dependency", expoDependency("^49.0.0"), "Expo SDK 49 is below"],
    ["Expo SDK 50", expoSdkInAppJson("50.0.0"), null],
  ];
  bundlerMakes(PLAIN_BUNDLE);

  for (const [situation, files, refusal] of table) {
    const run = await bundle(world.project(files));

    expect(run.exitCode, situation).toBe(refusal ? 1 : 0);
    if (refusal) {
      expect(run.output, situation).toContain(refusal);
      expect(run.output, situation).toContain("required for staged uploads.");
    }
  }
});

it("a known setup error says what to fix", async () => {
  for (const message of [unknownSherloBuildMessage("on"), NO_APP_ENTRY_MESSAGE]) {
    world.programs.on("npx", { stderr: `warning: slow disk\nError: ${message}\n`, code: 1 });

    const run = await bundle(world.project({}));

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("react-native bundle failed for ios:");
    expect(run.output).toContain(message);
    expect(run.output.indexOf(SETUP_LINE)).toBeGreaterThan(run.output.indexOf(message));
  }

  world.programs.on("npx", {
    stderr: `the first warning\n${"more noise\n".repeat(250)}SyntaxError in App.tsx\n`,
    code: 1,
  });

  const run = await bundle(world.project({}));

  expect(run.output).toContain("SyntaxError in App.tsx");
  expect(run.output).toContain("...");
  expect(run.output).not.toContain("the first warning");
  expect(run.output).not.toContain(SETUP_LINE);
});

it("the setup messages the CLI knows are the ones the SDK prints", () => {
  const sdkMessages: string[] = [unknownSherloBuildMessage("on"), NO_APP_ENTRY_MESSAGE];

  for (const marker of BUNDLER_SETUP_ERROR_MARKERS) {
    expect(
      sdkMessages.some((message) => message.includes(marker)),
      marker,
    ).toBe(true);
  }
});

it("runs the bundler with the shell, then the eas.json profile env and build.env, then SHERLO_BUILD", async () => {
  const shell = { FROM_SHELL: "shell", FROM_PROFILE: "shell", FROM_BUILD_ENV: "shell" };
  Object.assign(process.env, shell);
  const easJson = {
    build: {
      sherlo: {
        env: { FROM_PROFILE: "profile", FROM_BUILD_ENV: "profile", SHERLO_BUILD: "profile" },
      },
    },
  };
  const buildSettings = { env: { FROM_BUILD_ENV: "build.env", SHERLO_BUILD: "build.env" } };
  const table: [string, ProjectFiles, string[]][] = [
    [
      "Expo",
      {
        "package.json": { name: "my-app", main: "index.js", dependencies: { expo: "^51.0.0" } },
        "app.json": { expo: { sdkVersion: "51.0.0" } },
        "eas.json": easJson,
      },
      ["expo", "export:embed", "--minify=false", "--dev=false"],
    ],
    [
      "React Native",
      { "eas.json": easJson },
      ["react-native", "bundle", "--minify", "false", "--dev", "false"],
    ],
  ];
  bundlerMakes(PLAIN_BUNDLE);

  try {
    for (const [situation, files, command] of table) {
      await bundle(world.project(files), { buildSettings });

      const { args, env } = world.programs.calls("npx").at(-1)!;
      expect(args, situation).toEqual(expect.arrayContaining(command));
      expect(env, situation).toMatchObject({
        FROM_SHELL: "shell",
        FROM_PROFILE: "profile",
        FROM_BUILD_ENV: "build.env",
        SHERLO_BUILD: "storybook",
      });
    }
  } finally {
    for (const name of Object.keys(shell)) delete process.env[name];
  }

  // In a monorepo a relative entry file would be looked for in the workspace root.
  world.programs.on("npx", { stderr: "Unable to resolve the entry file", code: 1 });
  const projectRoot = world.project({});

  const run = await bundle(projectRoot);

  expect(run.exitCode).toBe(1);
  expect(world.programs.calls("npx").at(-1)!.args).toContain(path.join(projectRoot, "index.js"));
});

it("the bundler gets the entry file as an absolute path, also one of a package", async () => {
  const table: [string, ProjectFiles, string][] = [
    [
      "a package's file, as in a new Expo app",
      {
        "package.json": { name: "my-app", main: "expo-router/entry" },
        "node_modules/expo-router/package.json": { name: "expo-router", version: "58.0.0" },
        "node_modules/expo-router/entry.js": "",
      },
      "node_modules/expo-router/entry.js",
    ],
    [
      "a file of the project with no extension",
      { "package.json": { name: "my-app", main: "src/start" }, "src/start.tsx": "" },
      "src/start.tsx",
    ],
  ];
  bundlerMakes(PLAIN_BUNDLE);

  for (const [situation, files, entryFile] of table) {
    const projectRoot = world.project(files);

    await bundle(projectRoot);

    const { args } = world.programs.calls("npx").at(-1)!;
    expect(args, situation).toContain(path.join(fs.realpathSync(projectRoot), entryFile));
  }
});

it("the other platform's module map is never read", async () => {
  const projectRoot = world.project({
    "node_modules/.cache/sherlo/module-manifest.json": MODULE_MAP,
  });
  bundlerMakes(PLAIN_BUNDLE);

  const leftOver = await bundle(projectRoot);

  expect(leftOver.value!.results.ios!.moduleManifest).toBeUndefined();

  world.programs.on("npx", {
    argsInclude: "--platform android",
    writes: [
      { afterFlag: "--bundle-output", content: PLAIN_BUNDLE },
      { path: "node_modules/.cache/sherlo/module-manifest.json", content: MODULE_MAP },
    ],
  });

  const both = await bundle(projectRoot, { platforms: ["android", "ios"] });

  expect(both.value!.results.android!.moduleManifest!.raw.toString()).toBe(MODULE_MAP);
  expect(both.value!.results.ios!.moduleManifest).toBeUndefined();
});

it("the asset list is sorted", async () => {
  world.programs.on("npx", {
    writes: [
      { afterFlag: "--bundle-output", content: PLAIN_BUNDLE },
      { afterFlag: "--assets-dest", path: "icons/x.png", content: "a picture" },
      { afterFlag: "--assets-dest", path: "icons.png", content: "a picture" },
      { afterFlag: "--assets-dest", path: "drawable/b.png", content: "a picture" },
    ],
  });

  const run = await bundle(world.project({}));

  expect(run.value!.results.ios!.assetInventory).toEqual([
    "drawable/b.png",
    "icons.png",
    "icons/x.png",
  ]);
});

const MODULE_MAP = JSON.stringify({
  version: 1,
  header: {},
  moduleHashes: {},
  storyClosures: {},
});

function bundlerMakes(content: string | Buffer) {
  world.programs.on("npx", {
    writes: [
      {
        afterFlag: "--bundle-output",
        content: Buffer.from(content).toString("base64"),
        base64: true,
      },
    ],
  });
}

function bundle(
  projectRoot: string,
  {
    platforms = ["ios"],
    buildSettings = {},
  }: { platforms?: Platform[]; buildSettings?: { env?: Record<string, string> } } = {},
) {
  return world.run(() => buildBundles({ projectRoot, platformsToTest: platforms, buildSettings }));
}
