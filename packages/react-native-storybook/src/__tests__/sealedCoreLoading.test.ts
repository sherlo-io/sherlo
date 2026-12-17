/**
 * Loading the sealed core: what the SDK does with the core native code hands it, and what it does
 * with none.
 *
 * Native code is the react-native stub (./__mocks__/react-native): each test chooses what its
 * loadCore() answers, then imports the SDK fresh, because the core loads once per import. Unchosen,
 * it answers with the suite's fake core (./__mocks__/fakeSealedCore).
 *
 * No renderer runs here, so React and the modules getStorybook.tsx draws with are stand-ins: the
 * JSX runtime answers `{ type, props }`, which is enough to see which component the entry renders.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import {
  NativeModules,
  __getNativeErrors,
  __getSentMessages,
  __resetConnection,
  __resetNativeMode,
  __resetSealedCoreNative,
  __setNativeCompiledCoreVersion,
  __setNativeLoadCore,
  __setNativeMode,
  __setNativeVersion,
  fakeSealedCoreSource,
  nativePickOf,
} from "./__mocks__/react-native";
import { FAKE_CORE_VERSION, seamThisSdkSpeaks } from "./__mocks__/fakeSealedCore";
import { importedModules } from "./importedModules";
import { REQUIRED_MIN_NATIVE_VERSION } from "../sdk-compatibility.json";
import type { SealedCoreHost } from "../sealedCore/seam";

// src: this file is at src/__tests__/.
const SDK_SOURCE_DIR = path.resolve(__dirname, "..");
// The two scripts that fetch a real core from package storage, and the only test files that may
// import them: the pin's and the packaging check's, which test the pack, not a run, and the fake
// stored core only those two share.
const CORE_FETCHING_SCRIPTS = ["packSealedCore", "storedCore"].map((scriptName) =>
  path.resolve(SDK_SOURCE_DIR, "..", "scripts", scriptName),
);
const TESTS_OF_THE_PACK = [
  "sealedCorePin.test.ts",
  "sealedCorePackaging.test.ts",
  "__mocks__/fakeStoredCore.ts",
].map((testName) => path.join(SDK_SOURCE_DIR, "__tests__", testName));
// The seam this SDK speaks (SEAM_THIS_SDK_SPEAKS in ../sealedCore/loadSealedCore), and one before it.
const SEAM_THE_SDK_SPEAKS = seamThisSdkSpeaks();
const OLDER_SEAM = SEAM_THE_SDK_SPEAKS - 1;

vi.mock("react", () => ({
  default: { useEffect: () => {}, useRef: (initial: unknown) => ({ current: initial }) },
  useEffect: () => {},
  useRef: (initial: unknown) => ({ current: initial }),
}));
vi.mock("react/jsx-dev-runtime", () => ({
  jsxDEV: (type: unknown, props: unknown) => ({ type, props }),
  Fragment: Symbol("Fragment"),
}));
vi.mock("react/jsx-runtime", () => ({
  jsx: (type: unknown, props: unknown) => ({ type, props }),
  jsxs: (type: unknown, props: unknown) => ({ type, props }),
  Fragment: Symbol("Fragment"),
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("../getStorybook/components", () => ({ TestingMode: () => null }));
vi.mock("../getStorybook/hooks", () => ({ useHideSplashScreen: () => {} }));
vi.mock("../getStorybook/components/SherloStoryErrorBoundary", () => ({
  default: ({ children }: { children: unknown }) => children,
}));
vi.mock("../storyOfTheApp", () => ({
  StoryOfTheApp: ({ children }: { children: unknown }) => children,
}));
/** The person's own Storybook, as getStorybookComponent hands it back. */
const { PersonsStorybook } = vi.hoisted(() => ({ PersonsStorybook: () => null }));
vi.mock("../getStorybook/helpers", () => ({ getStorybookComponent: () => PersonsStorybook }));

type CoreOnTheGlobal = { installedWith?: Record<string, unknown> } | undefined;

function coreOnTheGlobal(): CoreOnTheGlobal {
  return (globalThis as { __SHERLO_CORE__?: CoreOnTheGlobal }).__SHERLO_CORE__;
}

/** The SDK's loader, fresh: the next call loads again, asking native once more. */
async function freshLoader() {
  vi.resetModules();
  return import("../sealedCore/loadSealedCore");
}

async function freshCompatibilityCheck() {
  vi.resetModules();
  return (await import("../checkSdkCompatibility")).default;
}

/** What the SDK's Storybook entry renders in `mode`, from a fresh import. */
async function whatTheEntryRenders(mode: string): Promise<unknown> {
  __setNativeMode(mode);
  vi.resetModules();
  const getStorybook = (await import("../getStorybook/getStorybook")).default;
  const view = { _preview: {} } as never;
  const SherloStorybookEntry = getStorybook(view);
  return SherloStorybookEntry();
}

/** A Storybook channel that records listeners and lets a test emit to them. */
function makeChannel() {
  const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};
  return {
    on: (event: string, listener: (...args: unknown[]) => void) => {
      (listeners[event] ??= []).push(listener);
    },
    off: () => {},
    emit(event: string, ...args: unknown[]) {
      (listeners[event] ?? []).forEach((listener) => listener(...args));
    },
  };
}

/** Whether `sherlo capture` and `sherlo open` start: both ask their road once they do. */
async function sherloFeaturesStart(): Promise<boolean> {
  const { startCaptureTransport, stopCaptureTransport } = await import("../captureTransport");
  const { startOpenStoryChannel, stopOpenStoryChannel } = await import("../openStoryChannel");
  const waitForACapture = vi.fn(() => new Promise<never>(() => {}));
  const waitForStory = vi.fn(() => new Promise<never>(() => {}));
  const view = { _storyIndex: { entries: {} } } as never;

  startCaptureTransport({ channel: makeChannel() as never, capture: { waitForACapture } });
  startOpenStoryChannel({
    view,
    channel: makeChannel() as never,
    atTheStoryBrowser: true,
    letterbox: { waitForStory },
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  stopCaptureTransport();
  stopOpenStoryChannel();

  return waitForACapture.mock.calls.length > 0 || waitForStory.mock.calls.length > 0;
}

const realFetch = globalThis.fetch;

beforeEach(() => {
  __resetNativeMode();
  __resetSealedCoreNative();
  delete (globalThis as { __SHERLO_CORE__?: unknown }).__SHERLO_CORE__;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("loading the sealed core", () => {
  it("the SDK loads the JS core once, when it is imported, in every mode", async () => {
    for (const mode of ["default", "storybook", "testing"]) {
      const loadCore = vi.fn(() => nativePickOf(fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS)));
      __setNativeLoadCore(loadCore);
      __setNativeMode(mode);
      vi.resetModules();

      await import("../index");
      expect(loadCore).toHaveBeenCalledTimes(1);

      const { getSealedCore } = await import("../sealedCore/loadSealedCore");
      expect(getSealedCore()).toBe(coreOnTheGlobal());
      getSealedCore();
      expect(loadCore).toHaveBeenCalledTimes(1);
    }
  });

  it("the JavaScript evaluates the core in global scope with indirect eval", async () => {
    const source =
      'var sherloCoreScopeProbe = "global";\n' + fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS);
    __setNativeLoadCore(() => nativePickOf(source));

    (await freshLoader()).getSealedCore();

    // Only code evaluated in global scope leaves its `var` on the global object: a direct eval in
    // the SDK's strict module, or a Function body, would keep it to itself.
    expect((globalThis as { sherloCoreScopeProbe?: string }).sherloCoreScopeProbe).toBe("global");
    delete (globalThis as { sherloCoreScopeProbe?: string }).sherloCoreScopeProbe;
  });

  it("the SDK installs the core with the host it hands it", async () => {
    __setNativeLoadCore(() => nativePickOf(fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS)));
    const { getSealedCore } = await freshLoader();
    const core = getSealedCore();

    expect(core).not.toBeNull();
    const host = coreOnTheGlobal()?.installedWith;
    expect(host).toBeDefined();
    expect(Object.keys(host!).sort()).toEqual(
      [
        "activateMocksForStory",
        "answerFindings",
        "awaitReady",
        "bundlerOrigin",
        "causeOfCrash",
        "clearMocks",
        "collectAppMetadata",
        "fetch",
        "isBundlerAssetUrl",
        "loggedErrors",
        "mergeStoryMocks",
        "monotonicNow",
        "native",
        "neverSettledOf",
        "playSteps",
        "providerFirstRenderedAt",
        "reachedRoute",
        "rulesInstalledProof",
        "rulesNeverMatched",
        "runner",
        "scenes",
        "setCaptureLogSink",
        "threwOf",
        "storyErrors",
        "storybookChannel",
        "storybookFacts",
        "storyOfTheAppFiber",
        "storyRecordingOf",
        "stillRealModulesOfStory",
        "unansweredRequestsOfStory",
        "warn",
      ].sort(),
    );
    // Native code as the SDK speaks to it, every call its own but the two reloads of the
    // JavaScript, which wait until it is idle (./launchArgument.test.ts).
    const SherloModule = (await import("../SherloModule")).default;
    const native = host!.native as typeof SherloModule;
    // The stillness check is held back until the scene says it is ready (../storyReady.ts).
    const reloads = ["openTesting", "reloadJavaScript", "stabilize"];
    expect(Object.keys(native).sort()).toEqual(Object.keys(SherloModule).sort());
    for (const call of Object.keys(SherloModule) as (keyof typeof SherloModule)[]) {
      if (reloads.includes(call)) expect(native[call], call).not.toBe(SherloModule[call]);
      else expect(native[call], call).toBe(SherloModule[call]);
    }
  });

  it("hands the core the fetch from before any mock wrapped it", async () => {
    const appsOwnFetch = vi.fn(async () => new Response("from the real network"));
    globalThis.fetch = appsOwnFetch as unknown as typeof fetch;
    __setNativeMode("storybook");
    __setNativeLoadCore(() => nativePickOf(fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS)));

    (await freshLoader()).getSealedCore();
    const host = coreOnTheGlobal()!.installedWith as { fetch: typeof fetch };

    // A story's network mock wraps the app's fetch...
    const { activateNetworkMocks } = await import("../mocking/network");
    activateNetworkMocks(
      {
        rules: [{ matcher: { url: "https://example.com/orders" }, answer: { body: "mocked" } }],
        passthrough: false,
        sockets: [],
      },
      () => {},
    );
    expect(globalThis.fetch).not.toBe(appsOwnFetch);
    expect(await (await globalThis.fetch("https://example.com/orders")).text()).toBe("mocked");

    // ...and the core's fetch still reaches the app's own.
    const answer = await host.fetch("https://example.com/orders");
    expect(await answer.text()).toBe("from the real network");
    expect(appsOwnFetch).toHaveBeenCalledTimes(1);

    const { clearNetworkMocks } = await import("../mocking/network");
    clearNetworkMocks();
  });

  it("a core whose seam this SDK does not speak is never installed", async () => {
    __setNativeLoadCore(() => nativePickOf(fakeSealedCoreSource(OLDER_SEAM)));

    const { getSealedCore } = await freshLoader();

    expect(getSealedCore()).toBeNull();
    expect(coreOnTheGlobal()?.installedWith).toBeUndefined();
  });

  it("a core whose seam this SDK does not speak fails the compatibility check in testing mode", async () => {
    __setNativeMode("testing");
    // A native version that clears the version gate, so only the seam can fail the check.
    __setNativeVersion(REQUIRED_MIN_NATIVE_VERSION);

    // The same native side with a core it speaks passes, so only the seam can fail it.
    expect((await freshCompatibilityCheck())()).toBe(true);
    expect(__getNativeErrors()).toEqual([]);

    __setNativeLoadCore(() => nativePickOf(fakeSealedCoreSource(OLDER_SEAM)));
    expect((await freshCompatibilityCheck())()).toBe(false);
    expect(__getNativeErrors()).toEqual([
      ["ERROR_SDK_COMPATIBILITY", expect.stringContaining(`seam ${OLDER_SEAM}`)],
    ]);
  });
});

describe("running with no core", () => {
  it("a native build with no core loader still renders Storybook, with Sherlo's features off", async () => {
    __setNativeLoadCore(null);

    expect(await whatTheEntryRenders("storybook")).toEqual({ type: PersonsStorybook, props: {} });
    expect((await import("../sealedCore/loadSealedCore")).getSealedCore()).toBeNull();
    expect(await sherloFeaturesStart()).toBe(false);
  });

  it("a native build with no core loader fails the compatibility check in testing mode", async () => {
    __setNativeMode("testing");
    // A native version that clears the version gate, so the missing loader is what fails the check.
    __setNativeVersion(REQUIRED_MIN_NATIVE_VERSION);
    __setNativeLoadCore(null);

    expect((await freshCompatibilityCheck())()).toBe(false);
    expect(__getNativeErrors()).toEqual([
      ["ERROR_SDK_COMPATIBILITY", expect.stringContaining("no core loader")],
    ]);
  });

  it("a core that throws while it evaluates still leaves Storybook rendering, with Sherlo's features off", async () => {
    __setNativeLoadCore(() => nativePickOf('throw new Error("the core broke");'));

    expect(await whatTheEntryRenders("storybook")).toEqual({ type: PersonsStorybook, props: {} });
    expect((await import("../sealedCore/loadSealedCore")).getSealedCore()).toBeNull();
    expect(await sherloFeaturesStart()).toBe(false);
  });

  it("with no core, a person's Storybook still turns on the mocks of the story they select", async () => {
    __setNativeMode("storybook");
    __setNativeLoadCore(null);
    vi.resetModules();

    const { getSealedCore } = await import("../sealedCore/loadSealedCore");
    const createMockable = (await import("../mocking/createMockable")).default;
    const { recordStorybookFacts } = await import("../getStorybook/storybookFacts");
    const { prepareStoryForRender } = await import("../getStorybook/sherloAnnotation");
    const { clearMocks } = await import("../mocking/registry");

    // What Storybook's start() was handed: one file of two stories, which mocking finds each of
    // through Storybook's index.
    const firstStoryId = "mocking-switch--first";
    const secondStoryId = "mocking-switch--second";
    const importPath = "./src/Switch.stories.tsx";
    recordStorybookFacts({
      storyIndex: {
        [firstStoryId]: { id: firstStoryId, title: "Mocking/Switch", name: "First", importPath },
        [secondStoryId]: { id: secondStoryId, title: "Mocking/Switch", name: "Second", importPath },
      },
      storyFiles: {
        [importPath]: {
          default: { title: "Mocking/Switch" },
          First: { parameters: { sherlo: { mocks: { "pkg/switch": { label: "first-mock" } } } } },
          Second: {
            parameters: { sherlo: { mocks: { "pkg/switch": { label: "second-mock" } } } },
          },
        },
      },
      previewAnnotations: [],
    });
    const mockable = createMockable("pkg/switch", { label: "real-switch" });

    expect(getSealedCore()).toBeNull();
    // Sherlo's decorator prepares each story the person selects, and renders it once that is done.
    await prepareStoryForRender(firstStoryId);
    expect(mockable.label).toBe("first-mock");

    await prepareStoryForRender(secondStoryId);
    expect(mockable.label).toBe("second-mock");

    clearMocks();
  });
});

/** Every file in a `__tests__` folder of the SDK's source: its tests and their stubs. */
function sdkTestFiles(): string[] {
  const filesUnder = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(dir, entry.name);
      return entry.isDirectory() ? filesUnder(entryPath) : [entryPath];
    });
  return filesUnder(SDK_SOURCE_DIR).filter(
    (file) => file.split(path.sep).includes("__tests__") && /\.tsx?$/.test(file),
  );
}

/** Every file a test file imports by a relative path, as an absolute path. */
function filesImportedBy(testFile: string): string[] {
  return importedModules(testFile)
    .filter((specifier) => specifier.startsWith("."))
    .map((specifier) => path.resolve(path.dirname(testFile), specifier));
}

describe("the core the SDK suite runs against", () => {
  it("the SDK suite runs against a fake core, never a built or fetched one", async () => {
    // Only the tests of the pack reach the scripts that fetch a real core.
    const fetchesARealCore = (importedFile: string) =>
      CORE_FETCHING_SCRIPTS.includes(importedFile.replace(/\.js$/, ""));
    const importsOfAFetchingScript = sdkTestFiles()
      .filter((testFile) => !TESTS_OF_THE_PACK.includes(testFile))
      .flatMap((testFile) =>
        filesImportedBy(testFile)
          .filter(fetchesARealCore)
          .map(
            (importedFile) => `${path.relative(SDK_SOURCE_DIR, testFile)} imports ${importedFile}`,
          ),
      );
    expect(importsOfAFetchingScript).toEqual([]);
    // The tests of the pack do import them, so the scan above finds an import when there is one.
    expect(filesImportedBy(TESTS_OF_THE_PACK[0]).filter(fetchesARealCore)).not.toEqual([]);

    // With no answer chosen, native code hands the SDK the fake core, and that is the core it runs.
    expect(JSON.parse(NativeModules.SherloModule.loadCore()).source).toBe(
      fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS),
    );
    expect((await freshLoader()).getSealedCore()?.version).toBe(FAKE_CORE_VERSION);
  });
});

/** The core's START, sent through the runner line the SDK handed the installed core. */
async function startSentByTheCore(): Promise<Record<string, unknown>> {
  const host = coreOnTheGlobal()!.installedWith as unknown as SealedCoreHost;
  // The app starts its line when it boots; a message sent before that waits for it.
  (await import("../connection/appLine")).startTheLine();
  __resetConnection();
  // The runner never answers here, so its answer is never awaited: the message goes out before the
  // SDK starts waiting for it.
  host.runner.send({ action: "START", snapshots: [] });
  await Promise.resolve();

  const [start] = __getSentMessages().filter((message) => message.action === "START");
  return start;
}

describe("reporting which core ran", () => {
  beforeEach(() => {
    // The SDK polls for the runner's answer; with fake timers it never does here.
    vi.useFakeTimers();
    // A testing-mode log line reads React Native's __DEV__.
    vi.stubGlobal("__DEV__", true);
    __setNativeCompiledCoreVersion("1.4.0");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("in testing mode the app reports which core ran: its origin, its version and the C core's version", async () => {
    __setNativeMode("testing");
    __setNativeLoadCore(() =>
      nativePickOf(fakeSealedCoreSource(SEAM_THE_SDK_SPEAKS), "override", FAKE_CORE_VERSION),
    );
    (await freshLoader()).getSealedCore();

    const start = await startSentByTheCore();

    expect(start.core).toEqual({
      origin: "override",
      version: FAKE_CORE_VERSION,
      cVersion: "1.4.0",
    });
  });

  it("an app with no core reports that none ran", async () => {
    __setNativeMode("testing");
    __setNativeLoadCore(() => nativePickOf(null));

    const { getSealedCore, reportWhichCoreRan } = await freshLoader();

    expect(getSealedCore()).toBeNull();
    expect(reportWhichCoreRan()).toEqual({ origin: "none", version: null, cVersion: "1.4.0" });
  });

  it("outside testing mode the app reports no core", async () => {
    __setNativeMode("storybook");
    const { getSealedCore, reportWhichCoreRan } = await freshLoader();
    getSealedCore();

    expect(reportWhichCoreRan()).toBeUndefined();
    const start = await startSentByTheCore();
    expect(start).toBeDefined();
    expect(start).not.toHaveProperty("core");
  });
});
