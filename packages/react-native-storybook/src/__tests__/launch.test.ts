/**
 * HOW THE SDK STARTS: the launch entry Sherlo writes (metro/launchTimeEntry.js), what each launch
 * turns on, and the two roads to the bundler.
 *
 * Native code is the react-native stub (./__mocks__/react-native), laid as a phone before each
 * fresh import of the SDK, and the core is the suite's fake. No native code runs here, so what the
 * launch argument does natively is read from the iOS and Android source.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as vm from "node:vm";
import { createElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { act, create } from "react-test-renderer";
import type { FakeSealedCore } from "./__mocks__/fakeSealedCore";
import {
  __emitMessageFromTheConnection,
  __getDialedAddresses,
  __getPhoneCalls,
  __getSentMessages,
  __resetConnection,
  __resetPhone,
  __setPhone,
} from "./__mocks__/react-native";
import { aBundlersLineWithTheAppOnIt } from "./bundlersLineWithTheApp";
import { writeSceneIntoBundle } from "./writeSceneIntoBundle";
import { JS_MODULE_VERSION } from "../sdk-compatibility.json";

const {
  launchEntrySource,
  APP_SIDE_REQUEST,
  STORYBOOK_SIDE_REQUEST,
} = require("../../metro/launchTimeEntry");
const { BUNDLER_STAMP } = require("../../metro/sherloLine.js");

const SDK_ROOT = path.resolve(__dirname, "..", "..");
const ANDROID_DIR = path.join(SDK_ROOT, "android/src/main/java/io/sherlo/storybookreactnative");

/** The id of the one scene the bundle holds, as Sherlo's bundler writes its list. */
const SCENE_ID = "inbox--full";

type Mode = "default" | "storybook" | "testing";
type SherloBuild = "storybook" | "app-and-storybook";

type Phone = {
  mode?: Mode;
  /** The id the launch was handed: a story's or a scene's. */
  storyId?: string;
  discover?: boolean;
  /** False when the JavaScript came from a file in the app, with no bundler beside it. */
  bundler?: boolean;
  /** The SDK version the app's native side was built with. */
  nativeVersion?: string;
};

/**
 * A fresh start of the app on this phone: the next import of the SDK reads it, and the bundle holds
 * one scene. Returns the fresh react-native stub.
 */
async function startThePhone({
  mode = "default",
  storyId,
  discover,
  bundler = true,
  nativeVersion = "3.0.0",
}: Phone = {}) {
  const lastState =
    storyId === undefined
      ? ""
      : JSON.stringify({ requestId: "r", nextSnapshot: { storyId }, discover });
  __setPhone({
    constants: { mode, lastState, nativeVersion },
    methods: { reloadJavaScript: () => {} },
  });
  __resetConnection();
  vi.resetModules();

  const reactNative = await import("./__mocks__/react-native");
  if (bundler) {
    reactNative.NativeModules.SourceCode = {
      getConstants: () => ({ scriptURL: "http://localhost:8081/index.bundle?platform=ios" }),
    };
  } else {
    delete reactNative.NativeModules.SourceCode;
  }

  await writeSceneIntoBundle(SCENE_ID, {
    filePath: "./src/inbox.scenes.tsx",
    sceneName: "Full",
    title: "Inbox",
    name: "Full",
    device: {} as never,
    loadFile: () => ({}),
  });
  return reactNative;
}

function fakeCore(): FakeSealedCore {
  return (globalThis as { __SHERLO_CORE__?: FakeSealedCore }).__SHERLO_CORE__!;
}

/** What the SDK handed the fake core's `method`, each time it called it. */
function handedToTheCore(method: string): any[] {
  return fakeCore()
    .calls.filter((call) => call.method === method)
    .map((call) => call.args[0]);
}

/**
 * Runs the launch entry of a build carrying `sherloBuild` on the phone, with the SDK's own modules
 * behind its requires. `holdsScenes` is a project with scene files. Loading the SDK starts its
 * line, as its index does. Returns what happened, in order.
 */
async function launch(
  sherloBuild: SherloBuild,
  {
    hasStorybook,
    holdsScenes = false,
    ...phone
  }: Phone & { hasStorybook?: boolean; holdsScenes?: boolean },
) {
  const reactNative = await startThePhone(phone);
  const { startTheLine } = await import("../connection");
  const { getSealedCore } = await import("../coreLoading");
  const { default: SherloModule } = await import("../SherloModule");
  const channel = await import("../openStoryChannel");
  const storyOfTheApp = await import("../storyOfTheApp");
  const captureLaunch = await import("../captureLaunch");
  const { currentAppFiber } = await import("../componentNames");

  const happened: string[] = [];
  const sdk = "@sherlo/react-native-storybook";
  const modules: Record<string, () => unknown> = {
    [sdk]: () => {
      happened.push("the SDK");
      getSealedCore();
      startTheLine();
      return {};
    },
    [sdk + "/dist/SherloModule.js"]: () => ({
      default: {
        getMode: () => {
          happened.push("the mode");
          return SherloModule.getMode();
        },
      },
    }),
    [sdk + "/dist/addStorybookToDevMenu.js"]: () => ({
      default: () => happened.push("the developer menu item"),
    }),
    [sdk + "/dist/openStoryChannel.js"]: () => ({
      startWaitingAsTheApp: () => {
        happened.push("the open and capture listeners");
        channel.startWaitingAsTheApp();
      },
    }),
    [sdk + "/dist/storyOfTheApp.js"]: () => ({
      wrapTheAppInStoryOfTheApp: () => {
        happened.push("the app wrapped");
        storyOfTheApp.wrapTheAppInStoryOfTheApp();
      },
    }),
    [sdk + "/dist/captureLaunch.js"]: () => captureLaunch,
    [STORYBOOK_SIDE_REQUEST]: () => {
      happened.push("the Storybook side");
      return {};
    },
    [APP_SIDE_REQUEST]: () => {
      happened.push("the app side");
      return {};
    },
  };

  const runLaunchEntry = vm.runInThisContext(
    "(function (require) {\n" +
      launchEntrySource(sherloBuild, hasStorybook, undefined, holdsScenes) +
      "\n})",
  );
  runLaunchEntry((moduleName: string) => {
    const loadModule = modules[moduleName];
    if (!loadModule) throw new Error("The launch entry required " + moduleName);
    return loadModule();
  });

  return { happened, reactNative, storyOfTheApp, currentAppFiber };
}

/**
 * Renders an app root inside the wrapper React Native was given, for real, with no provider of the
 * test's own around it. A host element stands for the app's views.
 */
function renderTheAppInItsWrapper(
  reactNative: Awaited<ReturnType<typeof startThePhone>>,
  theAppsViews: ReactElement = createElement("View", { testID: "root" }),
) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const Wrapper = reactNative.__getWrapperComponentProvider()?.() as ComponentType<{
    children: ReactNode;
  }>;
  let rendered!: ReturnType<typeof create>;
  act(() => {
    rendered = create(createElement(Wrapper, null, theAppsViews));
  });
  return { rendered, theAppsViews };
}

/** The body of the method that `signature` opens, to its closing brace. */
function methodBody(source: string, signature: RegExp, closingIndent: "" | "    " = ""): string {
  const start = source.search(signature);
  expect(start, String(signature)).toBeGreaterThanOrEqual(0);
  const rest = source.slice(start);
  return rest.slice(0, rest.indexOf("\n" + closingIndent + "}\n") + closingIndent.length + 3);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  __resetPhone();
  __resetConnection();
});

it("the SDK loads first, and each launch mode and build starts its own side", async () => {
  const builds: [SherloBuild, Mode, string[]][] = [
    ["app-and-storybook", "storybook", ["the SDK", "the mode", "the Storybook side"]],
    ["app-and-storybook", "testing", ["the SDK", "the mode", "the Storybook side"]],
    // A build carrying Storybook alone never reaches the app side, whatever the mode.
    ["storybook", "default", ["the SDK", "the Storybook side"]],
    ["storybook", "testing", ["the SDK", "the Storybook side"]],
  ];
  for (const [sherloBuild, mode, expected] of builds) {
    expect((await launch(sherloBuild, { mode })).happened, sherloBuild + " " + mode).toEqual(
      expected,
    );
  }
  expect(launchEntrySource("storybook")).not.toContain(APP_SIDE_REQUEST);

  // In a project with scenes, a launch that names one starts the app in either build.
  const theApp = ["the app wrapped", "the open and capture listeners", "the app side"];
  const sceneLaunch = { mode: "testing", storyId: SCENE_ID, holdsScenes: true } as const;
  expect((await launch("storybook", sceneLaunch)).happened).toEqual(["the SDK", ...theApp]);
  expect((await launch("app-and-storybook", sceneLaunch)).happened).toEqual([
    "the SDK",
    "the mode",
    "the developer menu item",
    ...theApp,
  ]);
  const storyLaunch = { ...sceneLaunch, storyId: "button--primary" };
  for (const sherloBuild of ["storybook", "app-and-storybook"] as const) {
    expect((await launch(sherloBuild, storyLaunch)).happened).toContain("the Storybook side");
  }

  // The app's root, tab bar included, is the app the play steps walk.
  const tab = createElement("View", { testID: "tab-inbox" });
  const tabBar = createElement("View", { testID: "tab-bar" }, tab);
  for (const sherloBuild of ["storybook", "app-and-storybook"] as const) {
    const started = await launch(sherloBuild, sceneLaunch);
    // The early-boot module's wrapper is set too (src/sceneBoot.ts); Storybook never starts here.
    started.storyOfTheApp.installTheWrapperThatWrapsWhenSherlosStorybookIsAbsent();
    started.storyOfTheApp.wrapTheAppInStoryOfTheApp();
    const { rendered } = renderTheAppInItsWrapper(started.reactNative, tabBar);
    expect(started.currentAppFiber()?.child?.memoizedProps).toBe(tabBar.props);
    expect(rendered.root.findByProps({ testID: "tab-inbox" })).toBeDefined();
    act(() => rendered.unmount());
  }

  // The same for an app with scene files and no Storybook.
  const scenesOnly = await launch("app-and-storybook", { mode: "testing", hasStorybook: false });
  expect(scenesOnly.currentAppFiber()).toBeUndefined();
  const { rendered } = renderTheAppInItsWrapper(scenesOnly.reactNative);
  expect(scenesOnly.currentAppFiber()?.child?.type).toBe("View");
  act(() => rendered.unmount());
  expect(scenesOnly.currentAppFiber()).toBeUndefined();

  // The Storybook roads set no wrapper: Storybook's decorator renders it.
  const withStorybook = await launch("app-and-storybook", { mode: "testing" });
  expect(withStorybook.reactNative.__getWrapperComponentProvider()).toBeUndefined();
});

it("a scenes-only app says hello, waits for a capture and answers it with the scene id", async () => {
  // The capture launched the app in testing mode on its scene, its JavaScript the bundler's.
  const { happened } = await launch("app-and-storybook", {
    mode: "testing",
    storyId: SCENE_ID,
    hasStorybook: false,
  });
  expect(happened).toEqual([
    "the SDK",
    "the app wrapped",
    "the open and capture listeners",
    "the app side",
  ]);
  // It has no Storybook side to reach.
  expect(launchEntrySource("app-and-storybook", false)).not.toContain(STORYBOOK_SIDE_REQUEST);
  expect(__getSentMessages()[0]).toMatchObject({ action: "hello" });
  expect(__getDialedAddresses()).toEqual(["ws://localhost:8081/sherlo/line"]);

  const [{ capture }] = handedToTheCore("startWaitingAsTheApp");
  const settings = { requiredMatches: 3, minScreenshotsCount: 6, intervalMs: 500 };
  const line = await aBundlersLineWithTheAppOnIt();
  // The app's code is the code this bundler serves: its launch entry set the stamp.
  const globals = globalThis as Record<string, unknown>;
  globals.__SHERLO_CODE_STAMP__ = BUNDLER_STAMP;

  try {
    const saying = { mode: "testing", stories: null, answer: null };
    const instruction = capture.waitForACapture(saying);
    expect(__getSentMessages()).toContainEqual({
      action: "waitForACapture",
      scenes: [SCENE_ID],
      codeStamp: BUNDLER_STAMP,
      ...saying,
    });
    await line.carryTheAppsLatestMessage();

    // `sherlo capture --scene` asks for the scene as a scene, and the core is handed it as one.
    const reply = line.ask({ action: "captureStory", sceneId: SCENE_ID, settings });
    await expect(instruction).resolves.toEqual({ sceneId: SCENE_ID, settings });

    // The core's next wait carries the scene's record, and the line hands it to the CLI.
    const recorded = { kind: "captured", sceneId: SCENE_ID };
    void capture.waitForACapture({ ...saying, answer: recorded }).catch(() => undefined);
    await line.carryTheAppsLatestMessage();
    await expect(reply).resolves.toEqual(recorded);
  } finally {
    delete globals.__SHERLO_CODE_STAMP__;
    line.close();
  }
});

it("the bundler listeners start only with a bundler, an edit reloads, and the wrapped root needs no provider", async () => {
  // A built app has no bundler beside it, so nothing waits there.
  for (const hasStorybook of [true, false]) {
    await launch("app-and-storybook", { hasStorybook, bundler: false });
    expect(handedToTheCore("startWaitingAsTheApp")).toEqual([]);
  }

  vi.spyOn(console, "log").mockImplementation(() => {});
  const withStorybook = await launch("app-and-storybook", {});
  expect(withStorybook.happened).toEqual([
    "the SDK",
    "the mode",
    "the developer menu item",
    "the open and capture listeners",
    "the app side",
  ]);
  const [{ letterbox, capture }] = handedToTheCore("startWaitingAsTheApp");
  expect(typeof letterbox.waitForStory).toBe("function");
  expect(typeof capture.waitForACapture).toBe("function");

  const scenesOnly = await launch("app-and-storybook", { mode: "testing", hasStorybook: false });
  expect(handedToTheCore("startWaitingAsTheApp")).toHaveLength(1);
  __emitMessageFromTheConnection({ action: "reload-after-edit", sceneId: SCENE_ID });
  expect(__getPhoneCalls().filter(([name]) => name === "reloadJavaScript")).toHaveLength(1);

  // A provider the wrapper lacks throws here, as it did on the phone.
  const { rendered, theAppsViews } = renderTheAppInItsWrapper(scenesOnly.reactNative);
  expect(rendered.toJSON()).toEqual({ type: "View", props: { testID: "root" }, children: null });
  expect(scenesOnly.currentAppFiber()?.child?.memoizedProps).toBe(theAppsViews.props);
  act(() => rendered.unmount());
});

it("importing the SDK tells native what mode and bundler setup the app has", async () => {
  const loaded = ["hello", "log", "JS_EVAL_COMPLETE"];
  const table: [Mode, { applied?: true; disabled?: true }, string[]][] = [
    ["default", { applied: true }, ["hello"]],
    ["storybook", { applied: true }, ["hello"]],
    ["testing", {}, loaded],
    ["testing", { applied: true }, [...loaded, "WITHSTORYBOOK_APPLIED"]],
    [
      "testing",
      { applied: true, disabled: true },
      [...loaded, "WITHSTORYBOOK_APPLIED", "WITHSTORYBOOK_DISABLED"],
    ],
  ];

  for (const [mode, { applied, disabled }, expected] of table) {
    await startThePhone({ mode, bundler: false });
    vi.stubGlobal("__sherloWithStorybookApplied", applied);
    vi.stubGlobal("__sherloStorybookDisabledFlag", disabled);
    await import("../index");

    expect(
      __getSentMessages().map((message) => message.action),
      mode,
    ).toEqual(expected);
    if (mode === "testing") {
      expect(__getSentMessages()[2]).toEqual({
        action: "JS_EVAL_COMPLETE",
        jsVersion: JS_MODULE_VERSION,
      });
    }
  }

  // A native side too old for this package: the compatibility error is what gets reported, never a
  // setup that looks in place.
  await startThePhone({ mode: "testing", bundler: false, nativeVersion: "1.0.0" });
  vi.stubGlobal("__sherloWithStorybookApplied", true);
  vi.stubGlobal("__sherloStorybookDisabledFlag", undefined);
  await import("../index");

  expect(__getSentMessages().map((message) => message.action)).toEqual(loaded);
  expect(__getPhoneCalls().filter(([method]) => method === "sendNativeError")).toEqual([
    [
      "sendNativeError",
      [
        "ERROR_SDK_COMPATIBILITY",
        expect.stringContaining("Sherlo native version 1.0.0 is below the required minimum"),
        expect.any(String),
      ],
    ],
  ]);
});

// Metro puts every import above a module's own statements, and the last import of the entry runs
// a scene file that imports the entry back: a value declared there would not be there yet.
it("a scene file that imports the SDK back finds every public value in place", () => {
  const entry = fs.readFileSync(path.join(SDK_ROOT, "src/index.ts"), "utf8");

  expect(entry).not.toMatch(/^export (const|let|var|function|class|default)\b/m);
  expect(entry).toMatch(/\} from (["'])\.\/publicCalls\1;/);
});

it("a launch is a capture, a runner's scene, a story or neither, and only a story or dev menu launch is Storybook mode", async () => {
  type Launch = Phone & {
    /** The stories Storybook indexed, or null when it has not started. */
    stories?: string[] | null;
  };
  type Answer = {
    id?: string;
    scene?: string;
    capture?: string;
    discover?: true;
    storybookMode: boolean;
  };
  const captured = { id: SCENE_ID, scene: SCENE_ID, capture: SCENE_ID, storybookMode: false };
  const table: [string, Launch, Answer][] = [
    ["a capture", { mode: "testing", storyId: SCENE_ID }, captured],
    [
      "a discovering capture",
      { mode: "testing", storyId: SCENE_ID, discover: true },
      { ...captured, discover: true },
    ],
    [
      "a runner's scene",
      { mode: "testing", storyId: SCENE_ID, bundler: false },
      { id: SCENE_ID, scene: SCENE_ID, storybookMode: false },
    ],
    // Asked at import, before Storybook recorded its stories, the id still counts as a scene.
    [
      "a story of a scene's id",
      { mode: "testing", storyId: SCENE_ID, stories: [SCENE_ID] },
      { id: SCENE_ID, storybookMode: false },
    ],
    [
      "a scene id before Storybook started",
      { mode: "testing", storyId: SCENE_ID, stories: null },
      { id: SCENE_ID, storybookMode: false },
    ],
    [
      "a story",
      { mode: "testing", storyId: "button--primary" },
      { id: "button--primary", storybookMode: true },
    ],
    ["no id", { mode: "testing", storyId: "" }, { storybookMode: true }],
    ["the dev menu", { mode: "storybook", storyId: SCENE_ID }, { storybookMode: true }],
    ["the app", { mode: "default", storyId: SCENE_ID, discover: true }, { storybookMode: false }],
  ];

  for (const [name, { stories = [], ...phone }, answer] of table) {
    await startThePhone(phone);
    if (stories) {
      const { recordStorybookFacts } = await import("../storybook");
      recordStorybookFacts({
        storyIndex: Object.fromEntries(stories.map((id) => [id, { id }])),
      } as never);
    }
    const captureLaunch = await import("../captureLaunch");
    const { default: isStorybookMode } = await import("../isStorybookMode");

    expect(
      {
        id: captureLaunch.idOfTheTestingLaunch(),
        scene: captureLaunch.sceneOfTheLaunchOfAnAppWithStorybook(),
        capture: captureLaunch.sceneOfTheCaptureOfAnAppWithStorybook(),
        discover: captureLaunch.discoverOfTheTestingLaunch(),
        storybookMode: isStorybookMode,
      },
      name,
    ).toEqual({ discover: false, ...answer });
  }
});

it("the capture launch argument starts testing on the named story, and an early reload waits for idle", async () => {
  // iOS: a launch with no runner address reads -sherloCapture as the module starts, in a debug
  // build only, and starts in testing mode driven by the capture, on the story it names. With the
  // address, the runner keeps driving and the id is the story kept.
  const ios = fs.readFileSync(path.join(SDK_ROOT, "ios", "SherloModuleCore.m"), "utf8");
  expect(ios).toContain('CAPTURE_ARGUMENT = @"-sherloCapture"');
  const init = methodBody(ios, /^- \(instancetype\)init \{/m);
  expect(init).toMatch(
    /if \(addressHandedAtLaunch\) \{[\s\S]*driver = DRIVER_RUNNER;[\s\S]*\[SherloModuleCore keepStory:\[SherloModuleCore captureArgument\]\];[\s\S]*\} else \{\s*\[SherloModuleCore startFromCaptureHandedAtLaunch\];/,
  );
  // The argument is read in one place, and it needs no debug build once the address is there.
  expect(ios.split("indexOfObject:CAPTURE_ARGUMENT").length - 1).toBe(1);
  const iosStart = methodBody(ios, /^\+ \(void\)startFromCaptureHandedAtLaunch \{/m);
  expect(iosStart).toMatch(/^#if DEBUG\n[\s\S]*^#endif$/m);
  expect(iosStart).toContain("[SherloModuleCore captureArgument]");
  // One helper sets the mode, the driver and the kept story; the capture's own move uses it too.
  expect(iosStart).toContain("[SherloModuleCore startCaptureTestingOn:");
  const iosCapture = methodBody(
    ios,
    /^\+ \(void\)startCaptureTestingOn:\(NSString \*\)storyId \{/m,
  );
  expect(iosCapture).toContain("currentMode = MODE_TESTING;");
  expect(iosCapture).toContain("driver = DRIVER_CAPTURE;");
  expect(iosCapture).toContain("[SherloModuleCore keepStory:storyId];");
  expect(methodBody(ios, /^- \(void\)openTesting:\(RCTBridge \*\)bridge/m)).toContain(
    "[SherloModuleCore startCaptureTestingOn:storyId]",
  );
  const iosKeep = methodBody(ios, /^\+ \(void\)keepStory:\(NSString \*\)storyId \{/m);
  expect(iosKeep).toContain('@"nextSnapshot": @{ @"storyId": storyId }');
  // A launch with only the address keeps the story path.
  expect(iosKeep).toContain("if (storyId.length == 0) return;");

  // Android: the first activity's intent carries the extra; a debuggable build only, and never
  // over a mode kept across the SDK's own restart.
  const provider = fs.readFileSync(path.join(ANDROID_DIR, "SherloInitProvider.java"), "utf8");
  expect(provider).toContain('CAPTURE_EXTRA = "sherloCapture"');
  expect(provider).toMatch(
    /intent\.hasExtra\(CAPTURE_EXTRA\)\) \{\s*SherloModuleCore\.startFromCaptureHandedAtLaunch\(\s*ctx, intent\.getStringExtra\(CAPTURE_EXTRA\)\);/,
  );
  expect(provider).toMatch(/startFromAddressHandedAtLaunch\(address, captureId\);/);
  expect(provider).toContain("intent.getStringExtra(CAPTURE_EXTRA)");
  const core = fs.readFileSync(path.join(ANDROID_DIR, "SherloModuleCore.java"), "utf8");
  const javaBody = (signature: RegExp) => methodBody(core, signature, "    ");
  const androidStart = javaBody(
    /public static void startFromCaptureHandedAtLaunch\(Context context, String storyId\) \{/,
  );
  expect(androidStart).toMatch(/FLAG_DEBUGGABLE\) != 0;\s*if \(!debuggable\) return;/);
  expect(androidStart).toContain("if (modeKeptAcrossRestart) return;");
  expect(androidStart).toContain("startCaptureTestingOn(storyId);");
  const androidCapture = javaBody(/private static void startCaptureTestingOn\(String storyId\) \{/);
  expect(androidCapture).toContain("keepStory(storyId);");
  expect(androidCapture).toContain("currentMode = MODE_TESTING;");
  expect(androidCapture).toContain("driver = DRIVER_CAPTURE;");
  expect(core.split("startCaptureTestingOn(storyId);").length - 1).toBe(2);
  expect(
    javaBody(
      /public static void startFromAddressHandedAtLaunch\(String address, String sceneId\) \{/,
    ),
  ).toMatch(/startTestingRun\(address\);[\s\S]*keepStory\(sceneId\);/);
  const androidKeep = javaBody(/private static void keepStory\(String storyId\) \{/);
  expect(androidKeep).toContain('nextSnapshot.put("storyId", storyId);');
  expect(androidKeep).toContain("if (storyId == null || storyId.isEmpty()) return;");

  // A reload asked within 100 ms of start, before the JavaScript ever went idle, waits for it.
  const idleCallbacks: Array<() => void> = [];
  vi.stubGlobal("requestIdleCallback", (callback: () => void) => idleCallbacks.push(callback));
  await startThePhone({ mode: "testing" });
  const { getSealedCore } = await import("../coreLoading");
  getSealedCore();
  const host = fakeCore().installedWith!;
  const reloads = () =>
    __getPhoneCalls().filter(([name]) => name === "reloadJavaScript" || name === "openTesting");

  host.native.reloadJavaScript();
  host.native.openTesting("scene--chat-list", {} as never);
  expect(reloads()).toEqual([]);

  for (const callback of idleCallbacks) callback();
  expect(reloads()).toEqual([
    ["reloadJavaScript", []],
    ["openTesting", ["scene--chat-list", "{}"]],
  ]);

  // A runtime with no idle callback still lets the JavaScript running now finish first.
  vi.stubGlobal("requestIdleCallback", undefined);
  vi.useFakeTimers();
  host.native.reloadJavaScript();
  expect(reloads()).toHaveLength(2);
  vi.runAllTimers();
  expect(reloads()).toHaveLength(3);
});

const OPENED_STORY = "typography--scales";
const STORYBOOKS_OWN_PICK = "typography--dense";

/** A letterbox the test never reaches: the fake core does not ask it. */
const unaskedLetterbox = { waitForStory: () => new Promise<never>(() => {}) };

/**
 * A Storybook that draws every story it is told to on its channel, and remembers which one is on
 * screen. `preview` is the part of it that names the story it starts on, before it starts.
 */
function makeStorybook() {
  const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};
  const channel = {
    on: (event: string, listener: (...args: unknown[]) => void) => {
      (listeners[event] ??= []).push(listener);
    },
    off: (event: string, listener: (...args: unknown[]) => void) => {
      listeners[event] = (listeners[event] ?? []).filter((each) => each !== listener);
    },
    emit: (event: string, ...args: unknown[]) => {
      [...(listeners[event] ?? [])].forEach((listener) => listener(...args));
    },
  };
  const storybook = {
    channel,
    onScreen: null as string | null,
    preview: {
      currentSelection: null as unknown,
      selectionStore: { selectionSpecifier: null as unknown },
    },
    view: null as never,
    /** Storybook's own start: it names its story, then draws it. */
    pickItsOwnFirstStory(storyId: string) {
      storybook.preview.selectionStore.selectionSpecifier = { storySpecifier: storyId };
      channel.emit("setCurrentStory", { storyId });
    },
  };
  storybook.view = { _preview: storybook.preview } as never;

  channel.on("setCurrentStory", (selection) => {
    const { storyId } = selection as { storyId: string };
    storybook.preview.currentSelection = { storyId };
    storybook.onScreen = storyId;
    channel.emit("storyRendered", storyId);
  });

  return storybook;
}

it("story collecting starts when Storybook shows or misses the story, after 10 seconds otherwise, never once stopped", async () => {
  await startThePhone();
  const { startOpenStoryChannel, stopOpenStoryChannel } = await import("../openStoryChannel");
  const started = () => handedToTheCore("startOpenStoryChannel").length;
  vi.useFakeTimers();

  /** A new Storybook, and the app asking to collect on it. */
  function collect(
    atTheStoryBrowser = true,
    prepare: (storybook: ReturnType<typeof makeStorybook>) => void = () => {},
  ) {
    stopOpenStoryChannel();
    fakeCore()?.calls.splice(0);
    const storybook = makeStorybook();
    prepare(storybook);
    startOpenStoryChannel({
      view: storybook.view,
      channel: storybook.channel,
      atTheStoryBrowser,
      letterbox: unaskedLetterbox,
    });
    return storybook;
  }

  // At once: a story is already shown, or the app shows itself and has no pick to wait for.
  collect(true, (storybook) => storybook.pickItsOwnFirstStory(STORYBOOKS_OWN_PICK));
  expect(started()).toBe(1);
  collect(false);
  expect(started()).toBe(1);

  // Once Storybook shows its own first story.
  const shows = collect();
  expect(started()).toBe(0);
  shows.pickItsOwnFirstStory(STORYBOOKS_OWN_PICK);
  expect(started()).toBe(1);

  // Once it says the story it named is missing; it says so once before it named any.
  const misses = collect();
  misses.channel.emit("storyMissing");
  expect(started()).toBe(0);
  misses.preview.selectionStore.selectionSpecifier = { storySpecifier: "no--such-story" };
  misses.channel.emit("storyMissing", "no--such-story");
  expect(started()).toBe(1);

  // After 10 seconds when it never says.
  collect();
  vi.advanceTimersByTime(9999);
  expect(started()).toBe(0);
  vi.advanceTimersByTime(1);
  expect(started()).toBe(1);

  const stopped = collect();
  stopOpenStoryChannel();
  stopped.pickItsOwnFirstStory(STORYBOOKS_OWN_PICK);
  vi.advanceTimersByTime(10000);
  expect(started()).toBe(0);
});

it("a story opened by a restart is not replaced by Storybook's first pick", async () => {
  await startThePhone();
  const { startOpenStoryChannel, stopOpenStoryChannel } = await import("../openStoryChannel");
  const { getSealedCore } = await import("../coreLoading");
  // As the real core's loop does when the letterbox already holds a story: start, ask, and put
  // the story it is handed on screen through Storybook's channel.
  (getSealedCore() as FakeSealedCore).startOpenStoryChannel = (start) => {
    start.channel.emit("setCurrentStory", { storyId: OPENED_STORY });
  };
  const storybook = makeStorybook();

  startOpenStoryChannel({
    view: storybook.view,
    channel: storybook.channel,
    atTheStoryBrowser: true,
    letterbox: unaskedLetterbox,
  });
  storybook.pickItsOwnFirstStory(STORYBOOKS_OWN_PICK);

  expect(storybook.onScreen).toBe(OPENED_STORY);
  stopOpenStoryChannel();
});

it("captures and story opens wait over the bundler line and give up, and a file bundle has neither", async () => {
  const story = "components-button--primary";
  const channel = { on: vi.fn(), off: vi.fn(), emit: vi.fn() };
  // A Storybook already showing a story: the letterbox opens at once.
  const view = { _preview: { currentSelection: { storyId: story } } } as never;

  async function theRoads(bundler: boolean) {
    await startThePhone({ bundler });
    const { startTheLine } = await import("../connection");
    startTheLine();
    return {
      ...(await import("../captureTransport")),
      ...(await import("../openStoryChannel")),
      ...(await import("../coreLoading")),
    };
  }

  const roads = await theRoads(true);
  roads.getSealedCore();
  vi.useFakeTimers();

  const captureSaying = { mode: "testing", stories: [story], answer: null };
  const instruction = roads.bundlerCapture()!.waitForACapture(captureSaying);
  expect(__getSentMessages().at(-1)).toEqual({
    action: "waitForACapture",
    scenes: [SCENE_ID],
    ...captureSaying,
  });
  // Another message the connection brings is not the answer.
  __emitMessageFromTheConnection({ action: "letterboxAnswer", storyId: "not-for-the-capture" });
  __emitMessageFromTheConnection({ action: "captureInstruction", storyId: story });
  await expect(instruction).resolves.toEqual({ storyId: story });

  const storySaying = { stories: [story], showing: null, atTheStoryBrowser: true, threw: null };
  const answer = roads.bundlerLetterbox()!.waitForStory(storySaying);
  expect(__getSentMessages().at(-1)).toEqual({ action: "waitForStory", ...storySaying });
  __emitMessageFromTheConnection({
    action: "captureInstruction",
    storyId: "not-for-the-letterbox",
  });
  __emitMessageFromTheConnection({ action: "letterboxAnswer", storyId: story });
  await expect(answer).resolves.toEqual({ storyId: story });

  // No answer within the time: the road itself is gone.
  const noCapture = expect(roads.bundlerCapture()!.waitForACapture(captureSaying)).rejects.toThrow(
    "Sherlo's line brought no captureInstruction within 25000ms",
  );
  const noStory = expect(roads.bundlerLetterbox()!.waitForStory(storySaying)).rejects.toThrow(
    "Sherlo's line brought no letterboxAnswer within 25000ms",
  );
  vi.advanceTimersByTime(25000);
  await noCapture;
  await noStory;

  // The core is handed the channel and never the view; with no road handed in, the bundler's own.
  const capture = { waitForACapture: vi.fn() };
  const letterbox = { waitForStory: vi.fn() };
  roads.startCaptureTransport({ channel, capture });
  roads.startOpenStoryChannel({ view, channel, atTheStoryBrowser: true, letterbox });
  roads.startCaptureTransport({ channel });
  roads.startOpenStoryChannel({ view, channel, atTheStoryBrowser: true });
  const [handedCapture, ownCapture] = handedToTheCore("startCaptureTransport");
  const [handedLetterbox, ownLetterbox] = handedToTheCore("startOpenStoryChannel");
  expect(handedCapture).toEqual({ channel, capture });
  expect(handedLetterbox).toEqual({ channel, atTheStoryBrowser: true, letterbox });
  expect(typeof ownCapture.capture.waitForACapture).toBe("function");
  expect(typeof ownLetterbox.letterbox.waitForStory).toBe("function");

  const fromAFile = await theRoads(false);
  fromAFile.getSealedCore();
  expect(fromAFile.bundlerCapture()).toBeNull();
  expect(fromAFile.bundlerLetterbox()).toBeNull();
  fromAFile.startCaptureTransport({ channel });
  fromAFile.startOpenStoryChannel({ view, channel, atTheStoryBrowser: true });
  expect(handedToTheCore("startCaptureTransport")).toEqual([]);
  expect(handedToTheCore("startOpenStoryChannel")).toEqual([]);
});
