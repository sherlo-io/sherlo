/**
 * Which file a launch starts from: the app's entry, the launch entry Sherlo serves in its place on
 * Storybook's default setup, and the copy of the app's entry inside a release bundle.
 */
import { EventEmitter } from "events";
import * as fs from "fs";
import * as http from "http";
import type { AddressInfo } from "net";
import * as path from "path";
import * as vm from "vm";

import { fixtureFileWriter, storybookWrapperStandInSource } from "../bundle/fixtureMetroConfig";
import { enterBundlingProcess } from "../bundlingProcess";
import {
  createProject,
  createdProjectRoots,
  removeCreatedProjects,
  resolveFrom,
  resolveRelativeFile,
  wrapConfig,
  type ResolveRequest,
} from "../launchTimeEntryFixtures";

const SDK_METRO_FOLDER = path.resolve(__dirname, "../../../metro");
const {
  findAppEntry,
  applyLaunchTimeEntry,
  APP_SIDE_REQUEST,
  STORYBOOK_SIDE_REQUEST,
  CODE_STAMP_GLOBAL,
} = require("../../../metro/launchTimeEntry");
const { appEntryCopyPath } = require("../../../metro/appEntryCopy");
const {
  findRootRegistrations,
  findStorybookEntry,
} = require("../../../metro/detectStorybookSetup");
const { BUNDLER_STAMP, LINE_PATH, PROTOCOL_VERSION } = require("../../../metro/sherloLine");
const { sherloCacheFolder } = require("../../../metro/projectPaths");

type WrapperCall = { wrapper: "older" | "newer"; options: Record<string, unknown> };

// Every stand-in wrapper records its calls here (storybookWrapperStandInSource).
const wrapperCalls: WrapperCall[] = [];
(globalThis as { __storybookWrapperCalls?: WrapperCall[] }).__storybookWrapperCalls = wrapperCalls;

const DEFAULT_SETUP_ENTRY =
  "import { AppRegistry } from 'react-native';\n" +
  "import { view } from './storybook.requires';\n" +
  "AppRegistry.registerComponent('main', () => view.getStorybookUI({}));\n";
const OLD_SETUP_ENTRY =
  "import { view } from './storybook.requires';\n" + "export default view.getStorybookUI({});\n";

/** A Storybook project: its app entry `index.js`, a Storybook entry file and both wrappers. */
function createStorybookProject(
  storybookEntry: string,
  moreFiles: Record<string, string> = {},
): string {
  return createProject({
    "package.json": JSON.stringify({ name: "fixture-app" }),
    "index.js": "require('./src/App');\n",
    "src/App.js": "module.exports = {};\n",
    ".rnstorybook/index.js": storybookEntry,
    ".rnstorybook/storybook.requires.ts": "export const view = {};\n",
    "node_modules/@storybook/react-native/package.json": JSON.stringify({
      name: "@storybook/react-native",
      version: "10.4.0",
    }),
    "node_modules/@storybook/react-native/withStorybook.js": storybookWrapperStandInSource("newer"),
    "node_modules/@storybook/react-native/metro/withStorybook.js":
      storybookWrapperStandInSource("older"),
    ...moreFiles,
  });
}

let olderWrapperFile: string;
let cachedOlderWrapper: NodeModule | undefined;
// One project on the default setup, wrapped once, shared by every case that only reads it.
let sharedRoot: string;
let sharedResolve: ResolveRequest;

beforeAll(() => {
  // withStorybook.js loads Storybook's older wrapper from the SDK's own folder, through Node's
  // module cache: put the stand-in in its place there.
  olderWrapperFile = require.resolve("@storybook/react-native/metro/withStorybook", {
    paths: [SDK_METRO_FOLDER],
  });
  cachedOlderWrapper = require.cache[olderWrapperFile];
  const olderStandIn = { exports: {} as unknown, loaded: true, id: olderWrapperFile };
  vm.runInThisContext(
    "(function (module, require) {\n" + storybookWrapperStandInSource("older") + "\n})",
  )(olderStandIn, require);
  require.cache[olderWrapperFile] = olderStandIn as unknown as NodeModule;

  sharedRoot = createStorybookProject(DEFAULT_SETUP_ENTRY);
  sharedResolve = wrapConfig(sharedRoot).resolver.resolveRequest;
  // Removed after all the tests, not after the first.
  createdProjectRoots.length = 0;
});

beforeEach(() => {
  wrapperCalls.length = 0;
});

afterEach(removeCreatedProjects);

afterAll(() => {
  if (cachedOlderWrapper) require.cache[olderWrapperFile] = cachedOlderWrapper;
  else delete require.cache[olderWrapperFile];
  fs.rmSync(sharedRoot, { recursive: true, force: true });
});

/** Metro asks for the bundle's own entry from the folder it bundles, followed by `/.`. */
const bundleEntryRequester = (root: string) => root + "/.";

const launchEntryFile = (root: string) => path.join(sherloCacheFolder(root), "launch-entry.js");

/** Asks `resolveRequest` as a release bundle does, with `dev` false. */
function askInARelease(
  resolveRequest: ResolveRequest,
  importer: string,
  moduleName: string,
  platform = "ios",
) {
  const context = { originModulePath: importer, resolveRequest: resolveRelativeFile, dev: false };
  return resolveRequest(context, moduleName, platform);
}

it("the app entry is found in the bundler's extension order", () => {
  const rows: [string, Record<string, string>, string[] | undefined, string][] = [
    [
      "the main field as a file",
      { "package.json": JSON.stringify({ main: "src/main" }), "src/main.tsx": "", "index.js": "" },
      undefined,
      "src/main.tsx",
    ],
    [
      "the main field as a package",
      {
        "package.json": JSON.stringify({ main: "expo-router/entry" }),
        "node_modules/expo-router/package.json": JSON.stringify({ name: "expo-router" }),
        "node_modules/expo-router/entry.js": "",
      },
      undefined,
      "node_modules/expo-router/entry.js",
    ],
    ["index alone", { "package.json": "{}", "index.ts": "" }, undefined, "index.ts"],
    [
      "TypeScript first, as Expo looks",
      { "index.js": "import './index.ts';\n", "index.ts": "" },
      ["ts", "tsx", "js"],
      "index.ts",
    ],
    // A bundler that names no order looks JavaScript first, as Storybook's own entry swap does.
    ["no order named", { "index.js": "", "index.ts": "" }, undefined, "index.js"],
    ["no source extension", { "index.svg": "", "index.js": "" }, ["ts", "js"], "index.js"],
  ];
  for (const [name, files, sourceExts, expected] of rows) {
    const root = createProject(files);
    expect(findAppEntry(root, sourceExts), name).toBe(path.join(root, expected));
  }

  const noEntryMessage =
    'Sherlo could not find your app\'s entry file. It looked for the "main" field in ' +
    "package.json, then for index.js. Sherlo needs the app's entry to choose between the app " +
    'and Storybook at launch, so add a "main" field that points to it.';
  const withoutEntry = createProject({
    "package.json": JSON.stringify({ main: "missing" }),
    "index.svg": "",
  });
  expect(() => findAppEntry(withoutEntry)).toThrow(noEntryMessage);

  // On the default setup the bundler stops there, rather than taking the old setup's road.
  const defaultSetupWithoutEntry = createStorybookProject(DEFAULT_SETUP_ENTRY);
  fs.rmSync(path.join(defaultSetupWithoutEntry, "index.js"));
  expect(() => wrapConfig(defaultSetupWithoutEntry)).toThrow(noEntryMessage);

  // The config's own order reaches the launch entry's app side.
  const root = createStorybookProject(DEFAULT_SETUP_ENTRY, {
    "index.js": "import './index.ts';\n",
    "index.ts": "require('./src/App');\n",
  });
  const { resolveRequest } = wrapConfig(
    root,
    {},
    { resolver: { sourceExts: ["ts", "tsx", "js"] } },
  ).resolver;
  expect(resolveFrom(resolveRequest, launchEntryFile(root), APP_SIDE_REQUEST).filePath).toBe(
    path.join(root, "index.ts"),
  );
});

it("only the bundle's own entry request gets the launch entry, and inside it the app side is the copy", () => {
  const launchEntry = { type: "sourceFile", filePath: launchEntryFile(sharedRoot) };

  expect(resolveFrom(sharedResolve, bundleEntryRequester(sharedRoot), "./index")).toEqual(
    launchEntry,
  );
  expect(fs.existsSync(launchEntry.filePath)).toBe(true);
  // The app's entry, imported from anywhere else, is the app's entry.
  expect(resolveFrom(sharedResolve, path.join(sharedRoot, "src/App.js"), "../index").filePath).toBe(
    path.join(sharedRoot, "index.js"),
  );
  expect(resolveFrom(sharedResolve, launchEntry.filePath, APP_SIDE_REQUEST).filePath).toBe(
    path.join(sharedRoot, "index.js"),
  );
  expect(resolveFrom(sharedResolve, launchEntry.filePath, STORYBOOK_SIDE_REQUEST).filePath).toBe(
    path.join(sharedRoot, ".rnstorybook/index.js"),
  );

  // In a release bundle the app side, and the app's entry as the Storybook entry imports it, is
  // the copy.
  const releaseEntry = path.join(sherloCacheFolder(sharedRoot), "launch-entry-release.js");
  expect(askInARelease(sharedResolve, releaseEntry, STORYBOOK_SIDE_REQUEST).filePath).toBe(
    path.join(sharedRoot, ".rnstorybook/index.js"),
  );
  expect(askInARelease(sharedResolve, releaseEntry, APP_SIDE_REQUEST).filePath).toContain(
    "app-entry-original",
  );
  const storybookEntry = path.join(sharedRoot, ".rnstorybook/index.js");
  expect(askInARelease(sharedResolve, storybookEntry, "../index").filePath).toContain(
    "app-entry-original",
  );
  expect(resolveFrom(sharedResolve, storybookEntry, "../index").filePath).toBe(
    path.join(sharedRoot, "index.js"),
  );
  expect(askInARelease(sharedResolve, storybookEntry, "../index", "web").filePath).toBe(
    path.join(sharedRoot, "index.js"),
  );

  // A linked install: the app's index.js is a symlink, and Metro answers with the real file.
  const linked = createStorybookProject(DEFAULT_SETUP_ENTRY);
  fs.mkdirSync(path.join(linked, "app-source"));
  fs.renameSync(path.join(linked, "index.js"), path.join(linked, "app-source/index.js"));
  fs.symlinkSync(path.join(linked, "app-source/index.js"), path.join(linked, "index.js"));
  expect(
    resolveFrom(
      wrapConfig(linked).resolver.resolveRequest,
      bundleEntryRequester(linked),
      "./index",
    ),
  ).toEqual({ type: "sourceFile", filePath: launchEntryFile(linked) });
});

it("the entry copy resolves imports as the original did, with errors from the original folder", () => {
  const root = createProject({
    "package.json": JSON.stringify({ name: "fixture-app" }),
    "index.js": "import '#/platform/polyfills';\nimport './src/App';\n",
    "src/platform/polyfills.js": "export {};\n",
    "src/App.js": "export {};\n",
    ".rnstorybook/index.js": "export default {};\n",
  });
  const { resolveRequest } = applyLaunchTimeEntry(
    { projectRoot: root, resolver: {} },
    path.join(root, ".rnstorybook/index.js"),
    "app-and-storybook",
  ).resolver;
  const copy: string = appEntryCopyPath(root, path.join(root, "index.js"));

  // What a Babel alias plugin makes of '#/platform/polyfills' in the copy's folder.
  const rewritten = path.relative(path.dirname(copy), path.join(root, "src/platform/polyfills"));
  expect(resolveFrom(resolveRequest, copy, rewritten)).toEqual({
    type: "sourceFile",
    filePath: path.join(root, "src/platform/polyfills.js"),
  });
  expect(resolveFrom(resolveRequest, copy, "./src/App")).toEqual({
    type: "sourceFile",
    filePath: path.join(root, "src/App.js"),
  });
  expect(() => resolveFrom(resolveRequest, copy, "./src/Missing")).toThrow(
    `Unable to resolve "./src/Missing" from "${path.join(root, "index.js")}"`,
  );
});

it("a web bundle keeps the app's entry, and other imports of the Storybook entry are refused", () => {
  expect(resolveFrom(sharedResolve, bundleEntryRequester(sharedRoot), "./index", "web")).toEqual({
    type: "sourceFile",
    filePath: path.join(sharedRoot, "index.js"),
  });

  expect(() =>
    resolveFrom(sharedResolve, path.join(sharedRoot, "src/App.js"), "../.rnstorybook"),
  ).toThrow(
    "src/App.js imports the Storybook entry file. On Storybook's default setup, Sherlo loads " +
      "Storybook itself, so remove that import.",
  );
});

it("a served bundle carries the bundler's stamp, address and still-real list, and a release bundle none", async () => {
  for (const storybookEntry of [DEFAULT_SETUP_ENTRY, OLD_SETUP_ENTRY]) {
    const root = createStorybookProject(storybookEntry);
    let beforeTheModules: any[] = [];
    const leaveBundlingProcess = enterBundlingProcess({}, []);
    let config: any;
    try {
      config = require("../../../metro/withStorybook")(
        {
          projectRoot: root,
          resolver: {},
          serializer: {
            customSerializer: (_entry: string, preModules: any[]) => {
              beforeTheModules = preModules;
              return "BUNDLE_BYTES";
            },
          },
        },
        {},
      );
    } finally {
      leaveBundlingProcess();
    }
    /** The scripts run before the modules of one bundle with an app module in it. */
    const scriptsOfABundle = () => {
      const graph = { dependencies: new Map([[path.join(root, "src/chat.ts"), {}]]) };
      config.serializer.customSerializer("index.js", [], graph, {
        createModuleId: () => 7,
        projectRoot: root,
      });
      return beforeTheModules.map((script) => script.output[0].data.code).join("\n");
    };

    // Built for a device, with nothing served yet.
    expect(scriptsOfABundle()).not.toContain("__sherloStillRealPaths");

    const bundler = http.createServer(
      config.server.enhanceMiddleware(
        (_request: unknown, response: http.ServerResponse) => response.end("the bundle"),
        {},
      ),
    );
    await new Promise<void>((resolve) => bundler.listen(0, "127.0.0.1", resolve));
    try {
      const origin = `http://127.0.0.1:${(bundler.address() as AddressInfo).port}`;
      const line: any = await (await fetch(origin + LINE_PATH)).json();
      expect(line.protocolVersion).toBe(PROTOCOL_VERSION);
      expect(await (await fetch(origin + "/index.bundle?platform=ios")).text()).toBe("the bundle");
    } finally {
      bundler.close();
    }
    expect(scriptsOfABundle()).toContain(
      'globalThis.__sherloStillRealPaths = {"7":"src/chat.ts"};',
    );

    // The stamp: in the launch entry on the default setup, in a polyfill on the old one.
    const stamped =
      storybookEntry === DEFAULT_SETUP_ENTRY
        ? [launchEntryFile(root)]
        : config.serializer.getPolyfills({});
    const sandbox: Record<string, unknown> = {};
    for (const file of stamped) {
      const stampLine = fs
        .readFileSync(file, "utf8")
        .split("\n")
        .find((source) => source.includes(CODE_STAMP_GLOBAL));
      if (stampLine) vm.runInNewContext(stampLine.replace("globalThis", "sandbox"), { sandbox });
    }
    expect(sandbox[CODE_STAMP_GLOBAL]).toBe(BUNDLER_STAMP);
  }

  // A release bundle that carries Sherlo: no stamp, and the same bytes from every bundler start.
  const root = createStorybookProject(DEFAULT_SETUP_ENTRY);
  const releaseEntryServed = (resolveRequest: ResolveRequest) =>
    fs.readFileSync(
      askInARelease(resolveRequest, bundleEntryRequester(root), "./index").filePath as string,
      "utf8",
    );
  const first = releaseEntryServed(wrapConfig(root).resolver.resolveRequest);
  expect(first).not.toContain(CODE_STAMP_GLOBAL);

  const oldSetupRoot = createStorybookProject(OLD_SETUP_ENTRY);
  const oldSetupRelease: any = wrapConfig(
    oldSetupRoot,
    { SHERLO_BUILD: "app-and-storybook" },
    {
      commandLine: ["--dev", "false"],
      options: { configPath: path.join(oldSetupRoot, ".rnstorybook") },
    },
  );
  for (const polyfill of oldSetupRelease.serializer.getPolyfills({})) {
    expect(fs.readFileSync(polyfill, "utf8")).not.toContain(CODE_STAMP_GLOBAL);
  }

  // A bundler started again makes a new stamp; the release entry does not change.
  const metroFolder = SDK_METRO_FOLDER + path.sep;
  const loadedMetroFiles = () =>
    Object.entries(require.cache).filter(([file]) => file.startsWith(metroFolder));
  const loadedBefore = loadedMetroFiles();
  for (const [file] of loadedBefore) delete require.cache[file];
  const leaveBundlingProcess = enterBundlingProcess({}, []);
  try {
    expect(require("../../../metro/sherloLine").BUNDLER_STAMP).not.toBe(BUNDLER_STAMP);
    const startedAgain = require("../../../metro/withStorybook")(
      { projectRoot: root, resolver: {}, serializer: {}, server: {} },
      {},
    );
    expect(releaseEntryServed(startedAgain.resolver.resolveRequest)).toBe(first);
  } finally {
    leaveBundlingProcess();
    for (const [file] of loadedMetroFiles()) delete require.cache[file];
    for (const [file, loaded] of loadedBefore) require.cache[file] = loaded;
  }
});

it("root registration means the default setup and an export alone the old one", () => {
  const rows: [string, string, "default" | "old"][] = [
    [
      "registerRootComponent imported, TypeScript",
      "import { registerRootComponent } from 'expo';\n" +
        "const Root: React.ComponentType = () => null;\n" +
        "registerRootComponent(Root as React.ComponentType);\n",
      "default",
    ],
    [
      "registerRootComponent required, JavaScript",
      "const { registerRootComponent } = require('expo');\nregisterRootComponent(() => null);\n",
      "default",
    ],
    [
      "AppRegistry imported, TypeScript",
      "import { AppRegistry } from 'react-native';\nconst name: string = 'main';\n" +
        "AppRegistry.registerComponent(name, () => Root);\n",
      "default",
    ],
    [
      "AppRegistry required, JavaScript",
      "const { AppRegistry } = require('react-native');\n" +
        "AppRegistry.registerComponent('main', () => Root);\n",
      "default",
    ],
    ["an export alone", OLD_SETUP_ENTRY, "old"],
    [
      "calls in comments and strings only",
      "// registerRootComponent(Root);\n" +
        "/* AppRegistry.registerComponent('main', () => Root); */\n" +
        'const note = "registerRootComponent(Root)";\n' +
        "const other = 'AppRegistry.registerComponent(a, b)';\n" +
        "const template = `registerRootComponent(${note})`;\n" +
        "export default function Root() { return null; }\n",
      "old",
    ],
    // A call anywhere in the file's code counts, inside a function too.
    [
      "a call inside a function",
      "const { AppRegistry } = require('react-native');\n" +
        "function later() { AppRegistry.registerComponent('main', () => Root); }\n",
      "default",
    ],
  ];
  for (const [name, storybookEntry, setup] of rows) {
    const root = createStorybookProject(storybookEntry);
    wrapperCalls.length = 0;

    const config = wrapConfig(root);

    // Each setup calls its own wrapper of Storybook's, and only the default one serves an entry.
    expect(
      wrapperCalls.map((call) => call.wrapper),
      name,
    ).toEqual([setup === "default" ? "newer" : "older"]);
    const entry = resolveFrom(
      config.resolver.resolveRequest,
      bundleEntryRequester(root),
      "./index",
    );
    expect(entry.filePath, name).toBe(
      setup === "default" ? launchEntryFile(root) : path.join(root, "index.js"),
    );
  }

  // What `sherlo init` rewrites: a statement of the file's own that registers, not one inside a
  // function.
  const registration = "registerRootComponent(Root);";
  const source =
    "import { registerRootComponent } from 'expo';\n" +
    "// registerRootComponent(Commented);\n" +
    `${registration}\n`;
  const found = findRootRegistrations(source);
  expect(found.usesImports).toBe(true);
  expect(
    found.registrations.map(({ start, end }: { start: number; end: number }) =>
      source.slice(start, end),
    ),
  ).toEqual([registration]);
  expect(findRootRegistrations(rows[rows.length - 1][1])).toEqual({
    registrations: [],
    usesImports: false,
  });

  // The default setup turns Storybook on, and off with the build setting.
  for (const [sherloBuild, enabled] of [
    ["app-and-storybook", true],
    ["off", false],
  ] as const) {
    wrapperCalls.length = 0;
    wrapConfig(sharedRoot, { SHERLO_BUILD: sherloBuild });
    expect(
      wrapperCalls.map((call) => call.wrapper),
      sherloBuild,
    ).toEqual(["newer"]);
    expect(wrapperCalls[0].options, sherloBuild).toMatchObject({ enabled });
  }
});

it("the entry is found in the default or a named config folder, else none", () => {
  const rows: [string, string | undefined, string | null][] = [
    [".rnstorybook/index.tsx", undefined, ".rnstorybook/index.tsx"],
    ["custom/index.js", "custom", "custom/index.js"],
    [".rnstorybook/main.ts", undefined, null],
  ];
  for (const [file, configPath, found] of rows) {
    const root = createProject({ [file]: "" });
    expect(findStorybookEntry(root, configPath), file).toBe(found && path.join(root, found));
  }
});

type LineMessage = Record<string, any>;

/** A socket on the bundler's line, every message it is sent, and a question answered on it. */
async function socketOnTheLine(origin: string) {
  const ws = require("ws");
  const socket = new ws(`ws://${origin}${LINE_PATH}`);
  await new Promise((resolve) => socket.once("open", resolve));
  const received: LineMessage[] = [];
  const waiters: Array<{
    matches: (m: LineMessage) => boolean;
    resolve: (m: LineMessage) => void;
  }> = [];
  socket.on("message", (data: unknown) => {
    const message = JSON.parse(String(data));
    received.push(message);
    const index = waiters.findIndex((waiter) => waiter.matches(message));
    if (index !== -1) waiters.splice(index, 1)[0].resolve(message);
  });
  let asked = 0;
  return {
    received,
    close: () => socket.terminate(),
    send: (message: LineMessage) => socket.send(JSON.stringify(message)),
    /** The next message sent to this socket that matches, once it arrives. */
    next: (matches: (m: LineMessage) => boolean) =>
      new Promise<LineMessage>((resolve) => waiters.push({ matches, resolve })),
    /** A question, and its reply. Asked by the app's own socket, it lands after all the app said. */
    ask(question: LineMessage): Promise<LineMessage> {
      asked += 1;
      const askId = String(asked);
      const reply = new Promise<LineMessage>((resolve) =>
        waiters.push({ matches: (m) => m.action === "reply" && m.askId === askId, resolve }),
      );
      socket.send(JSON.stringify({ ...question, askId }));
      return reply.then((m) => m.reply);
    },
  };
}

it("an edit to a file an open scene draws reaches the scene without leaving it", async () => {
  const SCENE = "inbox--full";
  const SETTINGS = { requiredMatches: 3, timeoutMs: 20000 };
  // The project's Metro, whose `ws` the line mounts with, as in a real project.
  const root = createStorybookProject(DEFAULT_SETUP_ENTRY, {
    "node_modules/metro/package.json": JSON.stringify({ name: "metro", version: "0.83.0" }),
    "node_modules/ws/index.js": `module.exports = require(${JSON.stringify(require.resolve("ws"))});\n`,
  });
  fixtureFileWriter(root)("src/Inbox.js", "module.exports = 'Inbox';\n");
  const config = wrapConfig(root) as unknown as {
    server: { enhanceMiddleware: (middleware: unknown, metroServer: unknown) => any };
  };
  // Metro's server, as far as the line reaches into it: the file watcher its graph rebuilds from.
  const watcher = new EventEmitter();
  const metroServer = {
    getBundler: () => ({ getBundler: () => ({ getWatcher: () => watcher }) }),
  };
  const bundler = http.createServer(
    config.server.enhanceMiddleware(
      (_request: unknown, response: http.ServerResponse) => response.end("the bundle"),
      metroServer,
    ),
  );
  await new Promise<void>((resolve) => bundler.listen(0, "127.0.0.1", resolve));
  const origin = `127.0.0.1:${(bundler.address() as AddressInfo).port}`;
  const sockets: Array<{ close: () => void }> = [];

  try {
    // The first request mounts the line.
    await fetch(`http://${origin}${LINE_PATH}`);

    // The app, booted on the scene in testing mode, waits for its capture.
    const app = await socketOnTheLine(origin);
    sockets.push(app);
    app.send({
      action: "hello",
      protocolVersion: PROTOCOL_VERSION,
      nativeVersion: "3.0.0",
      jsVersion: "3.0.0",
    });
    const waits = (answer: LineMessage | null) =>
      app.send({
        action: "waitForACapture",
        mode: "testing",
        stories: null,
        scenes: [SCENE],
        codeStamp: BUNDLER_STAMP,
        answer,
      });
    const nextInstruction = () => app.next((m) => m.action === "captureInstruction");
    waits(null);
    await app.ask({ action: "whatIsOnScreen" });

    // `sherlo open --scene` captures the scene, then lets go of the line.
    const driver = await socketOnTheLine(origin);
    sockets.push(driver);
    const handed = nextInstruction();
    const captured = driver.ask({ action: "captureStory", sceneId: SCENE, settings: SETTINGS });
    expect(await handed).toEqual({
      action: "captureInstruction",
      sceneId: SCENE,
      settings: SETTINGS,
    });
    const comeBack = nextInstruction();
    waits({ kind: "scene", sceneId: SCENE });
    expect(await captured).toEqual({ kind: "scene", sceneId: SCENE });
    expect(await comeBack).toEqual({ action: "captureInstruction" });
    driver.close();
    waits(null);
    await app.ask({ action: "whatIsOnScreen" });

    // Sherlo's own writes under node_modules are no edit; the app's screen file is.
    const reload = app.next((m) => m.action === "reload-after-edit");
    watcher.emit("change", {
      eventsQueue: [{ filePath: path.join(sherloCacheFolder(root), "scenes.json") }],
    });
    watcher.emit("change", { eventsQueue: [{ filePath: path.join(root, "src/Inbox.js") }] });
    watcher.emit("change", { eventsQueue: [{ filePath: path.join(root, "src/Inbox.js") }] });
    expect(await reload).toEqual({ action: "reload-after-edit", sceneId: SCENE });

    // The JavaScript starts again on the same connection, booted on the scene, and is handed the
    // same scene to walk: the phone shows the edit, still on the scene.
    const handedAgain = nextInstruction();
    app.send({ action: "JS_EVAL_COMPLETE" });
    waits(null);
    expect(await handedAgain).toEqual({
      action: "captureInstruction",
      sceneId: SCENE,
      settings: SETTINGS,
    });
    expect(app.received.filter((m) => m.action === "reload-after-edit")).toHaveLength(1);
  } finally {
    sockets.forEach((socket) => socket.close());
    bundler.close();
  }
});
