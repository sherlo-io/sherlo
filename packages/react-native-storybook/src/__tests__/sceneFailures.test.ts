// What a scene records when its steps or its ready rule do not go as written, as the sealed core
// reads it: the answers of `playSteps` and `awaitReady`. The phone is the React Native fake, the app
// on screen is the fibers React would hold, and the scene is written into the generated list.
import * as fs from "fs";
import { afterEach, expect, it, vi } from "vitest";
import { version } from "../../package.json";
import { __resetConnection, __resetPhone, __setPhone } from "./__mocks__/react-native";
import { writeSceneIntoBundle } from "./writeSceneIntoBundle";

const SCENE_ID = "chat--conversation";
const SCENE_FILE = "./src/chat.scenes.tsx";
const FRAME = { x: 0, y: 100, width: 390, height: 60 };
const TOUCH_HIT = { reachedReact: true, hitClass: "RCTView", missing: [] };

const globals = globalThis as Record<string, any>;

afterEach(() => {
  __resetPhone();
  __resetConnection();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const name of [
    "__sherloDeclaredImports",
    "__SHERLO_CORE__",
    "__DEV__",
    "__r",
    "__d",
    "__c",
    "__registerSegment",
    "ErrorUtils",
  ]) {
    delete globals[name];
  }
});

/** One view of the app: its native tag, what React holds and the text it draws. */
type View = {
  tag: number;
  type?: string;
  props?: Record<string, unknown>;
  text?: string;
  instance?: Record<string, unknown>;
};

/** What the app shows now, and on which route. */
type Screen = { route: string; views: View[] };

function fiberOf(view: View, parent: any): any {
  const props = view.props ?? {};
  const fiber: any = {
    type: view.type ?? "RCTView",
    pendingProps: props,
    memoizedProps: props,
    stateNode: {
      canonical: { nativeTag: view.tag, publicInstance: { tag: view.tag, ...view.instance } },
    },
    return: parent,
  };
  if (view.text !== undefined) {
    fiber.child = { type: null, pendingProps: view.text, memoizedProps: view.text, return: fiber };
  }
  return fiber;
}

/** The app: a navigation container over the views of the screen now on. */
function appRoot(screen: () => Screen): any {
  const value = { getRootState: () => ({ index: 0, routes: [{ name: screen().route }] }) };
  const root: any = { type: () => null, pendingProps: { value }, memoizedProps: { value } };
  Object.defineProperty(root, "child", {
    get: () => {
      const top = fiberOf({ tag: 1 }, root);
      let previous: any;
      for (const view of screen().views) {
        const fiber = fiberOf(view, top);
        if (previous) previous.sibling = fiber;
        else top.child = fiber;
        previous = fiber;
      }
      return top;
    },
  });
  return root;
}

/** The native module's answers about the screen now on. */
function nativeScreen(screen: () => Screen) {
  const node = (id: number, children: object[]) => ({
    id,
    className: "RCTViewComponentView",
    isVisible: true,
    ...FRAME,
    children,
  });
  return {
    getInspectorData: async () =>
      JSON.stringify({
        viewHierarchy: node(
          1,
          screen().views.map((view) => node(view.tag, [])),
        ),
        density: 1,
        fontScale: 1,
      }),
    getViewVisibility: async (ids: string) => {
      const drawn = new Set(screen().views.map((view) => view.props?.testID));
      return JSON.stringify(
        Object.fromEntries(
          (JSON.parse(ids) as string[]).map((id) => [id, drawn.has(id) ? "visible" : "absent"]),
        ),
      );
    },
  };
}

/** A freshly started app in testing mode with one scene, and what the SDK handed the core. */
async function theApp(
  scene: { play?: unknown[]; ready?: unknown },
  methods: Record<string, (...args: any[]) => unknown>,
) {
  vi.useFakeTimers();
  globals.__DEV__ = true;
  vi.spyOn(console, "log").mockImplementation(() => {});
  __resetPhone();
  __setPhone({ constants: { mode: "testing", nativeVersion: version }, methods });
  vi.resetModules();
  await writeSceneIntoBundle(SCENE_ID, {
    filePath: SCENE_FILE,
    sceneName: "Conversation",
    title: "Chat",
    name: "Conversation",
    loadFile: () => ({ default: { scenes: { Conversation: scene } } }),
  });
  await import("../index");
  return globals.__SHERLO_CORE__.installedWith;
}

/** The answer of a call, the stopped clock moved past every limit of the scene. */
async function answered<T>(call: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(15_000);
  return call;
}

const shown = (testID: string, tag: number): View => ({ tag, props: { testID } });

it("a scene that never reaches its screen says why", async () => {
  const limit = { timeoutMs: 2_000, requestsIdle: false };
  const signIn: Screen = { route: "SignIn", views: [shown("signin", 2)] };
  const none = { testIDs: [], more: 0 };

  // [what happens, the scene, the screen, what the steps answer, what the ready wait answers]
  const rows = [
    {
      case: "the first tap is missing and the ready view never comes",
      scene: { play: [{ tap: "Inbox" }], ready: { testID: "inbox", ...limit } },
      screen: signIn,
      steps: { played: [] },
      ready: {
        outcome: "timed-out",
        ready: "inbox",
        stayedOn: ["SignIn"],
        seen: { testIDs: ["signin"], more: 0 },
      },
    },
    {
      case: "a target is missing though the ready view is on screen",
      scene: { play: [{ tap: "Inbox" }], ready: { testID: "signin", ...limit } },
      screen: signIn,
      steps: { played: [], missing: { tap: "Inbox" }, limitMs: 5_000 },
    },
    {
      case: "a ready step times out",
      scene: {
        play: [{ ready: { testID: "never", ...limit } }],
        ready: { testID: "signin", ...limit },
      },
      screen: signIn,
      steps: { played: [] },
      ready: {
        outcome: "timed-out",
        ready: "signin",
        stayedOn: ["SignIn"],
        seen: { testIDs: ["signin"], more: 0 },
      },
    },
    {
      case: "the scene is never ready",
      scene: { ready: { testID: ["chat", "composer"], ...limit } },
      screen: { route: "Home", views: [shown("list", 2), shown("row-1", 3)] },
      steps: { played: [] },
      ready: {
        outcome: "timed-out",
        ready: "chat, composer",
        stayedOn: ["Home"],
        seen: { testIDs: ["list", "row-1"], more: 0 },
      },
    },
    {
      case: "the screen has no test id",
      scene: { ready: { testID: "chat", ...limit } },
      screen: { route: "Home", views: [] },
      steps: { played: [] },
      ready: { outcome: "timed-out", ready: "chat", stayedOn: ["Home"], seen: none },
    },
  ];

  for (const row of rows) {
    const screen = () => row.screen;
    const host = await theApp(row.scene, nativeScreen(screen));
    (await import("../componentNames")).rememberStoryOfTheApp(appRoot(screen));

    expect(await answered(host.playSteps(SCENE_ID)), row.case).toEqual(row.steps);
    if (row.ready) {
      expect(await answered(host.awaitReady(SCENE_ID)), row.case).toEqual(row.ready);
    }
  }

  // The ready view shows before the last step: noted with the step, and the steps play on.
  const home: Screen = { route: "Home", views: [] };
  home.views = [
    {
      tag: 2,
      props: {
        testID: "first",
        onPress: () => home.views.push(shown("done", 4)),
      },
    },
    { tag: 3, props: { testID: "second", onPress: () => {} } },
  ];
  let host = await theApp(
    { play: [{ tap: "first" }, { tap: "second" }], ready: { testID: "done", ...limit } },
    nativeScreen(() => home),
  );
  (await import("../componentNames")).rememberStoryOfTheApp(appRoot(() => home));
  expect(await answered(host.playSteps(SCENE_ID))).toEqual({
    played: [{ tap: "first" }, { tap: "second" }],
    readyTooEarly: { atStep: 1, of: 2 },
  });

  // Any other failed step is the scene's own error, the steps before it answered.
  const one: Screen = {
    route: "Home",
    views: [{ tag: 2, props: { testID: "first", onPress: () => {} } }],
  };
  host = await theApp(
    {
      play: [{ tap: "first" }, { open: "app://nowhere" }, { ready: { testID: "first", ...limit } }],
    },
    nativeScreen(() => one),
  );
  (await import("../componentNames")).rememberStoryOfTheApp(appRoot(() => one));
  (await import("./__mocks__/react-native")).__setOpenURL(async () => {
    throw new Error("no activity found");
  });
  expect(await answered(host.playSteps(SCENE_ID))).toEqual({ played: [{ tap: "first" }] });
  expect(host.causeOfCrash(SCENE_ID).message).toContain(
    "no app takes app://nowhere: no activity found",
  );
});

it("played steps are recorded in order, never with the typed text", async () => {
  const chat: Screen = { route: "Chat", views: [shown("composer", 9)] };
  const home: Screen = {
    route: "Home",
    views: [
      { tag: 2, props: { testID: "Connections", onPress: () => {} } },
      { tag: 3, props: { onLongPress: () => {} }, text: "Row", type: "RCTText" },
      {
        tag: 4,
        type: "RCTSinglelineTextInputView",
        props: { testID: "chat.input.message", onChange: () => {} },
        instance: { setNativeProps: () => {} },
      },
      shown("row", 5),
    ],
  };
  let now = home;
  const host = await theApp(
    {
      play: [
        { tap: "Connections" },
        { longPress: { text: "Row" } },
        { type: { testID: "chat.input.message", text: "On my way" } },
        { swipe: { testID: "row", direction: "left" } },
        { open: "app://chat/1" },
        { ready: { testID: "composer", requestsIdle: false } },
      ],
    },
    { ...nativeScreen(() => now), swipe: async () => ({ ...TOUCH_HIT, hitTag: 5 }) },
  );
  (await import("../componentNames")).rememberStoryOfTheApp(appRoot(() => now));
  (await import("./__mocks__/react-native")).__setOpenURL(async () => {
    now = chat;
  });

  const outcome = await answered(host.playSteps(SCENE_ID));

  expect(outcome).toEqual({
    played: [
      { tap: "Connections" },
      { longPress: "Row" },
      { type: "chat.input.message" },
      { swipe: "row", direction: "left" },
      { open: "app://chat/1" },
    ],
  });
  expect(JSON.stringify(outcome)).not.toContain("On my way");
});

it("a lazily mocked module first imported by a step does not draw the app’s root again", async () => {
  const DATASOURCE = "src/store/chat.datasource";
  const SHIM_ID = 0;
  const DATASOURCE_ID = 1;
  /** When the mock's split bundle lands if no step asked for the chat first: a cold bundler cache. */
  const BUNDLE_LANDS_AFTER_MS = 5_000;

  let route = "home";
  let rootRenders = 1;
  const events: string[] = [];
  let readThread = () => {};
  // The chat screen reads its thread from the store as it renders; a throw there reaches the root's
  // error boundary, which renders the app again from home.
  const renderTheApp = () => {
    if (route !== "chat") return "home";
    try {
      readThread();
      return "chat-thread";
    } catch {
      rootRenders += 1;
      route = "home";
      return "home";
    }
  };

  const host = await theApp(
    {
      play: [
        { open: "myapp://chat" },
        { ready: { testID: "chat-thread", requestsIdle: false, timeoutMs: 2_000 } },
      ],
    },
    {
      getViewVisibility: async (ids: string) => {
        const drawn = renderTheApp();
        return JSON.stringify(
          Object.fromEntries(
            (JSON.parse(ids) as string[]).map((id) => [id, id === drawn ? "visible" : "absent"]),
          ),
        );
      },
    },
  );

  // Metro's own module runtime, with the store's stand-in as metro/mockShims.js writes it.
  globals.ErrorUtils = { reportFatalError: () => {} };
  const runtime = fs.readFileSync(
    require.resolve("metro-runtime/src/polyfills/require.js"),
    "utf8",
  );
  // eslint-disable-next-line no-new-func
  new Function("global", "__DEV__", "__METRO_GLOBAL_PREFIX__", runtime)(globals, false, "");
  const { createLazyMockable, mock } = await import("../mocking");
  globals.__d(
    (
      _global: unknown,
      require: (id: number) => unknown,
      _importDefault: unknown,
      _importAll: unknown,
      module: { exports: unknown },
      _exports: unknown,
      dependencyMap: number[],
    ) => {
      module.exports = createLazyMockable(DATASOURCE, () => require(dependencyMap[0]) as never);
    },
    SHIM_ID,
    [DATASOURCE_ID],
  );
  globals.__d(
    () => {
      throw new Error("chat store needs a native module");
    },
    DATASOURCE_ID,
    [],
  );
  readThread = () => globals.__r(SHIM_ID).loadThread();
  globals.__sherloDeclaredImports = {
    storyFiles: {
      [SCENE_FILE]: [{ specifier: "./store/chat.datasource", moduleKey: DATASOURCE }],
    },
    mockedModules: [DATASOURCE],
  };

  // The bundle lands once the chat is opened, or after a cold bundler's wait if nothing opens it.
  let land: () => void = () => {};
  const landed = new Promise<void>((resolve) => {
    land = () => {
      if (!events.includes("mock bundle landed")) events.push("mock bundle landed");
      resolve();
    };
  });
  (await import("./__mocks__/react-native")).__setOpenURL(async (url: string) => {
    events.push(`opened ${url}`);
    route = "chat";
    land();
  });
  // The bundler's transform of a story file adds the specifier as written, a third argument.
  const mockAsBundled: (
    importModule: () => Promise<Record<string, unknown>>,
    definition: Record<string, unknown>,
    specifierAsWritten: string,
  ) => ReturnType<typeof mock> = mock;
  const storeMock = mockAsBundled(
    () => landed.then(() => globals.__r.importAll(SHIM_ID)),
    { loadThread: () => ["the mocked thread"] },
    "./store/chat.datasource",
  );
  const { activateSceneMocks } = await import("../storyMocks");
  activateSceneMocks(SCENE_ID, [{ mocks: [storeMock] }], SCENE_FILE);

  const playing = host.playSteps(SCENE_ID);
  await vi.advanceTimersByTimeAsync(BUNDLE_LANDS_AFTER_MS);
  land();
  expect(await answered(playing)).toEqual({ played: [{ open: "myapp://chat" }] });
  expect(rootRenders).toBe(1);
  expect(events).toEqual(["mock bundle landed", "opened myapp://chat"]);
});
