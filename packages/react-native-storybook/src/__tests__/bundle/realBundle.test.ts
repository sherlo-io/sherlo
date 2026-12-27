// ---------------------------------------------------------------------------
// What a real bundle carries, and what it starts
// ---------------------------------------------------------------------------
//
// Builds fixture apps with REAL Metro, through the real bundler wrapper (metro/withStorybook.js).
// Metro.runBuild takes the same road as `npx react-native bundle`: the entry is a path. Every
// package a bundle reads (the SDK, Storybook's runtime, React Native) is a small stand-in in
// CommonJS, so a bundle runs in a plain JavaScript context and the test reads what it started.

import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";
import { transformSync } from "esbuild";

import {
  SDK_FOLDER_IN_FIXTURE,
  createFixtureRoot,
  fixtureFileWriter,
  sherloMetroConfig,
  storybookWrapperStandInSource,
  writeSdkPackageJson,
  writeStandInPackage,
} from "./fixtureMetroConfig";

const Metro = require("metro");
const { sherloCacheFolder } = require("../../../metro/projectPaths");

const PACKAGE_ROOT = path.resolve(__dirname, "../../..");
const SDK_DIST = path.join("node_modules", "@sherlo", "react-native-storybook", "dist") + path.sep;
const STORYBOOK = path.join("node_modules", "@storybook") + path.sep;
// What the app's connection code is known by in a bundle: the event native code raises for each
// message, and the path a bundler mounts the connection at.
const CONNECTION_EVENT = "SherloMessage";
const CONNECTION_PATH = "/sherlo/line";

const RELEASE_COMMAND = ["bundle", "--dev", "false"];

/** An app on the old setup: its root imports the SDK and the Storybook config folder. */
function createOldSetupApp(): string {
  const root = createFixtureRoot("sherlo-bundle-off-");
  const write = fixtureFileWriter(root);

  write(
    "index.js",
    "const { isStorybookMode } = require('@sherlo/react-native-storybook');\n" +
      "const Storybook = require('./.rnstorybook');\n" +
      "global.renderedRoot = isStorybookMode ? Storybook : 'THE_APP';\n",
  );
  write(".rnstorybook/main.js", "module.exports = { stories: [], addons: [] };\n");
  write(".rnstorybook/index.js", "module.exports = 'STORYBOOK';\n");

  // The SDK: its real exports map, and the real stand-in a build without Sherlo gets.
  writeSdkPackageJson(write);
  for (const file of ["offStandIn", "preconditions/index"]) {
    const source = fs.readFileSync(path.join(PACKAGE_ROOT, "src", `${file}.ts`), "utf8");
    write(
      `${SDK_FOLDER_IN_FIXTURE}/dist/${file}.js`,
      transformSync(source, { loader: "ts", format: "cjs", target: "es2018" }).code,
    );
  }
  writeStandInPackage(write, "react-native", "0.81.0", "exports.Alert = {};\n");

  return root;
}

/**
 * An app on the default setup, with a story file and a scene file. The SDK's entry reaches the
 * connection and the list of the bundle's scenes, as the real one does.
 */
function createDefaultSetupApp(): string {
  const root = createFixtureRoot("sherlo-bundle-on-");
  const write = fixtureFileWriter(root);
  const sdk = (file: string, source: string) =>
    write(`${SDK_FOLDER_IN_FIXTURE}/dist/${file}`, source);

  write("package.json", JSON.stringify({ name: "fixture-app", main: "index.js" }));
  // A relative import: from Sherlo's cache folder, where a copy of the entry runs, it would not
  // resolve by itself.
  write("index.js", "const app = require('./src/App');\nglobal.launched = app.name;\n");
  write("src/App.js", "module.exports = { name: 'THE_APP' };\n");
  write(
    "src/Home.scenes.js",
    "const { scenes } = require('@sherlo/react-native-storybook/scenes');\n" +
      "exports.default = scenes({ scenes: { Default: {} } });\n",
  );
  write("src/Widget.stories.js", "exports.default = { title: 'Widget' };\nexports.Basic = {};\n");

  write(
    ".rnstorybook/main.js",
    "module.exports = { stories: ['../src/**/*.stories.js'], addons: [] };\n",
  );
  write(
    ".rnstorybook/index.js",
    "require('./storybook.requires');\n" +
      "const { AppRegistry } = require('react-native');\n" +
      "AppRegistry.registerComponent('main', function () { return 'StorybookUI'; });\n" +
      "global.launched = 'STORYBOOK';\n",
  );
  // Present, so Sherlo does not run Storybook's generator to write it.
  write(
    ".rnstorybook/storybook.requires.js",
    "const { start } = require('@storybook/react-native');\n" +
      "const normalizedStories = [{ req: require.context('../src', true, /^\\.\\/(?:(?!\\.)(?=.)[^/]*?\\.stories\\.js)$/) }];\n" +
      "exports.view = start({ annotations: [], storyEntries: normalizedStories });\n",
  );

  writeSdkPackageJson(write);
  sdk(
    "index.js",
    "require('./bundledScenes');\nrequire('./connection/appLine');\nexports.isStorybookMode = false;\n",
  );
  sdk(
    "connection/appLine.js",
    `exports.messageEvent = '${CONNECTION_EVENT}';\nexports.bundlerLinePath = '${CONNECTION_PATH}';\n`,
  );
  // The mode comes from the native module, which the test hands the bundle.
  sdk(
    "SherloModule.js",
    "exports.default = { getMode: function () { " +
      "return global.nativeModuleProxy.SherloModule.getConstants().mode; } };\n",
  );
  sdk(
    "addStorybookToDevMenu.js",
    "exports.default = function () { global.storybookToggleAdded = true; };\n",
  );
  sdk("openStoryChannel.js", "exports.startWaitingAsTheApp = function () {};\n");
  sdk(
    "getStorybook/index.js",
    "exports.default = function () {};\n" +
      "exports.recordWhatStartWasHanded = function () {};\n" +
      "exports.keepStartedStorybook = function () {};\n",
  );
  sdk("bundledScenes.js", "exports.default = {};\n");
  sdk("sceneBoot.js", "");
  sdk("scenes.js", "exports.scenes = function (scenes) { return scenes; };\n");
  // The one decision of a scene launch, as src/captureLaunch.ts makes it: the launch's id is one
  // of the bundle's scenes. The test hands the bundle that id.
  sdk(
    "captureLaunch.js",
    "var bundledScenes = require('./bundledScenes').default;\n" +
      "exports.launchNamesABundledScene = function () {\n" +
      "  return !!global.launchedId && !!bundledScenes[global.launchedId];\n" +
      "};\n",
  );
  sdk(
    "storyOfTheApp.js",
    "exports.wrapTheAppInStoryOfTheApp = function () { global.appWrapped = true; };\n",
  );

  writeStandInPackage(
    write,
    "@storybook/react-native",
    "10.4.0",
    "exports.start = function () { return { getStorybookUI: function () {} }; };\n",
  );
  write(
    "node_modules/@storybook/react-native/withStorybook.js",
    storybookWrapperStandInSource("newer"),
  );
  writeStandInPackage(
    write,
    "react-native",
    "0.81.0",
    "exports.AppRegistry = { registerComponent: function (name) { global.registeredRoot = name; } };\n",
  );

  return root;
}

type Bundle = { bundledModules: string[]; code: string };

/** The config for `root` as the bundling process with `env` makes it, and a build with it. */
async function bundlerFor(root: string, env: Record<string, string>) {
  const { config, modulesOfLatestBuild } = await sherloMetroConfig(
    root,
    { env, commandLine: RELEASE_COMMAND },
    { configPath: path.join(root, ".rnstorybook") },
  );
  return async (dev = false): Promise<Bundle> => {
    const { code } = await Metro.runBuild(config, {
      entry: "index.js",
      platform: "ios",
      dev,
      minify: false,
    });
    return { bundledModules: modulesOfLatestBuild(), code };
  };
}

/** Runs a bundle as a launch in `mode` on `launchedId`, and returns what it left behind. */
function launch(bundle: Bundle, mode = "default", launchedId?: string): Record<string, unknown> {
  const appGlobal: Record<string, unknown> = {
    launchedId,
    nativeModuleProxy: { SherloModule: { getConstants: () => ({ mode }) } },
  };
  vm.runInNewContext(bundle.code, appGlobal);
  return appGlobal;
}

const sdkModulesIn = ({ bundledModules }: Bundle) =>
  bundledModules.filter((file) => file.includes(SDK_DIST)).map((file) => file.split(SDK_DIST)[1]);

const storybookModulesIn = ({ bundledModules }: Bundle) =>
  bundledModules.filter((file) => file.includes(STORYBOOK));

describe("a real bundle", () => {
  let offRoot: string;
  let onRoot: string;
  let off: Bundle;
  let appAndStorybook: Bundle;
  let storybookAlone: Bundle;
  let debug: Bundle;

  // One after another: each config load sets the bundling process's globals and working folder.
  beforeAll(async () => {
    offRoot = createOldSetupApp();
    onRoot = createDefaultSetupApp();
    // Nothing set, in a release bundle: Sherlo is off.
    off = await (await bundlerFor(offRoot, {}))();
    const both = await bundlerFor(onRoot, { SHERLO_BUILD: "app-and-storybook" });
    appAndStorybook = await both();
    debug = await both(true);
    storybookAlone = await (await bundlerFor(onRoot, { SHERLO_BUILD: "storybook" }))();
  }, 120_000);

  afterAll(() => {
    for (const root of [offRoot, onRoot]) {
      // Unset when beforeAll failed before it made the fixture.
      if (root) fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("a release bundle with Sherlo off holds no Sherlo, Storybook or connection code", () => {
    const configFolder = path.join(offRoot, ".rnstorybook") + path.sep;

    expect(sdkModulesIn(off)).toEqual(["offStandIn.js"]);
    expect(storybookModulesIn(off)).toEqual([]);
    expect(off.bundledModules.filter((file) => file.startsWith(configFolder))).toEqual([]);
    expect(
      off.bundledModules.filter((file) => file.startsWith(sherloCacheFolder(offRoot))),
    ).toEqual([]);
    expect(off.code).not.toContain(CONNECTION_EVENT);
    expect(off.code).not.toContain(CONNECTION_PATH);
    // It runs: the root imports the config folder and still renders the app.
    expect(launch(off).renderedRoot).toBe("THE_APP");

    // CONTROL: a bundle with Sherlo on holds all of them.
    expect(sdkModulesIn(appAndStorybook)).toContain(path.join("connection", "appLine.js"));
    expect(storybookModulesIn(appAndStorybook).length).toBeGreaterThan(0);
    expect(appAndStorybook.code).toContain(CONNECTION_EVENT);
    expect(appAndStorybook.code).toContain(CONNECTION_PATH);
  });

  it("a release bundle with Sherlo on picks app or Storybook at launch, and a debug bundle keeps the app's entry", () => {
    // The app, with Storybook in the developer menu, or Storybook, and the app's side never runs.
    const appLaunch = launch(appAndStorybook);
    expect(appLaunch.launched).toBe("THE_APP");
    expect(appLaunch.storybookToggleAdded).toBe(true);
    expect(appLaunch.registeredRoot).toBeUndefined();
    const storybookLaunch = launch(appAndStorybook, "storybook");
    expect(storybookLaunch.launched).toBe("STORYBOOK");
    expect(storybookLaunch.registeredRoot).toBe("main");

    // The app's side is a copy of the app entry, whose imports resolve as the original's did.
    expect(appAndStorybook.bundledModules).toContain(
      path.join(sherloCacheFolder(onRoot), "app-entry-original.js"),
    );
    expect(appAndStorybook.bundledModules).toContain(path.join(onRoot, "src/App.js"));

    // A build of Storybook alone starts the app, wrapped, for a launch on one of its scenes.
    expect(launch(storybookAlone, "testing", "home--default")).toMatchObject({
      launched: "THE_APP",
      appWrapped: true,
    });
    const storyLaunch = launch(storybookAlone, "testing", "widget--basic");
    expect(storyLaunch.launched).toBe("STORYBOOK");
    expect(storyLaunch.appWrapped).toBeUndefined();

    expect(debug.code).not.toContain(".getMode()");
    expect(debug.code).toContain("global.launched = app.name");
    expect(appAndStorybook.code).toContain(".getMode()");
  });
});
