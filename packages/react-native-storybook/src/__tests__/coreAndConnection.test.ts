/**
 * The sealed core the SDK loads when it is imported, and the app's one connection, which goes
 * through native code (src/connection/appLine).
 *
 * The phone is the react-native stub (./__mocks__/react-native) and the core is the fake one
 * native code hands over (./__mocks__/fakeSealedCore). Each case imports the SDK fresh.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { createElement, type ReactElement } from "react";
import { act, create } from "react-test-renderer";
import {
  __emitMessageFromTheConnection,
  __getDialedAddresses,
  __getNativeErrors,
  __getPhoneCalls,
  __getSentMessages,
  __resetConnection,
  __resetPhone,
  __resetSealedCoreNative,
  __setNativeLoadCore,
  __setPhone,
  fakeSealedCoreSource,
  nativePickOf,
} from "./__mocks__/react-native";
import { FAKE_CORE_VERSION, seamThisSdkSpeaks } from "./__mocks__/fakeSealedCore";
import { JS_MODULE_VERSION } from "../sdk-compatibility.json";
import {
  COMPILED_CORE_NATIVE_METHODS,
  COMPILED_CORE_R8_KEEP_RULE,
  SHERLO_PROTOCOL_VERSION,
} from "../sealedCore";
import type { SealedCoreHost, StorybookFacts } from "../sealedCore";
import { seamTheSdkSpeaksIn } from "../../scripts/sdkSeam.js";

// Other people's packages whose source Vitest cannot load.
vi.mock("@storybook/react-native-theming", () => ({ theme: {}, darkTheme: {} }));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));

// packages/react-native-storybook: this file is at src/__tests__/.
const SDK_ROOT = path.resolve(__dirname, "..", "..");
const SEAM = seamThisSdkSpeaks();
const BUNDLER = "http://localhost:8081";

type Mode = "default" | "storybook" | "testing";
type CoreOnTheGlobal = { installedWith?: SealedCoreHost; calls?: unknown[] };

const realFetch = globalThis.fetch;
const global_ = globalThis as Record<string, unknown>;

beforeEach(() => {
  // Read by React Native's log lines and by react-test-renderer.
  vi.stubGlobal("__DEV__", true);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  __resetPhone();
  __resetConnection();
  __resetSealedCoreNative();
  delete global_.__SHERLO_CORE__;
  delete global_.__STORYBOOK_ADDONS_CHANNEL__;
  globalThis.fetch = realFetch;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A new run of the app's JavaScript on a phone in `mode`, served by a bundler or from a file. */
async function launch(mode: Mode, { bundler = false } = {}): Promise<void> {
  __resetConnection();
  delete global_.__SHERLO_CORE__;
  __setPhone({ constants: { mode, nativeVersion: "3.0.0", compiledCoreVersion: "1.4.0" } });
  vi.resetModules();
  if (!bundler) return;
  const { NativeModules } = await import("react-native");
  NativeModules.SourceCode = {
    getConstants: () => ({ scriptURL: `${BUNDLER}/index.bundle?platform=ios` }),
  };
}

const installedHost = (): SealedCoreHost | undefined =>
  (global_.__SHERLO_CORE__ as CoreOnTheGlobal | undefined)?.installedWith;

const actionsSent = (): string[] => __getSentMessages().map((message) => message.action);

it("the core loads once, evaluated in global scope, and gets the unwrapped fetch and plain Storybook facts", async () => {
  const source = `var sherloCoreScopeProbe = "global";\n${fakeSealedCoreSource(SEAM)}`;
  for (const mode of ["default", "storybook", "testing"] as const) {
    await launch(mode);
    const loadCore = vi.fn(() => nativePickOf(source));
    __setNativeLoadCore(loadCore);

    await import("../index");
    const { getSealedCore } = await import("../coreLoading");
    getSealedCore();

    expect(getSealedCore(), mode).toBe(global_.__SHERLO_CORE__);
    expect(loadCore, mode).toHaveBeenCalledTimes(1);
  }
  // Only code evaluated in global scope leaves its `var` on the global object.
  expect(global_.sherloCoreScopeProbe).toBe("global");
  delete global_.sherloCoreScopeProbe;

  const appsOwnFetch = vi.fn(async () => new Response("from the real network"));
  globalThis.fetch = appsOwnFetch as unknown as typeof fetch;
  const channel = { on: () => {}, off: () => {}, emit: () => {} };
  global_.__STORYBOOK_ADDONS_CHANNEL__ = channel;
  await launch("storybook");
  const { recordStorybookFacts } = await import("../storybook");
  const { getSealedCore } = await import("../coreLoading");
  const { activateNetworkMocks, clearNetworkMocks } = await import("../mocking");
  const facts: StorybookFacts = { storyIndex: {}, storyFiles: {}, previewAnnotations: [] };
  recordStorybookFacts(facts);
  getSealedCore();
  const host = installedHost()!;

  expect(host.storybookFacts()).toBe(facts);
  expect(host.storybookChannel()).toBe(channel);

  // A story's network mock wraps the app's fetch, and the core's still reaches the app's own.
  activateNetworkMocks(
    {
      rules: [{ matcher: { url: "https://example.com/orders" }, answer: { body: "mocked" } }],
      passthrough: false,
      sockets: [],
    },
    () => {},
  );
  expect(await (await globalThis.fetch("https://example.com/orders")).text()).toBe("mocked");
  expect(await (await host.fetch("https://example.com/orders")).text()).toBe(
    "from the real network",
  );
  clearNetworkMocks();
});

it("with no core Storybook still renders, testing fails the compatibility check, and picked stories keep their mocks", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const withoutACore = [
    { name: "no core loader", loadCore: null, why: "no core loader" },
    {
      name: "a core that throws",
      loadCore: () => nativePickOf('throw new Error("the core broke");'),
      why: "the core broke",
    },
    {
      name: "a core of an unknown seam",
      loadCore: () => nativePickOf(fakeSealedCoreSource(SEAM - 1)),
      why: `seam ${SEAM - 1}`,
    },
  ];
  const PersonsStorybook = () => createElement("PersonsStorybook");
  const view = {
    _preview: {},
    _channel: { on: () => {}, off: () => {}, emit: () => {} },
    getStorybookUI: () => PersonsStorybook,
  } as never;

  for (const { name, loadCore, why } of withoutACore) {
    // A person's Storybook, beside a bundler.
    await launch("storybook", { bundler: true });
    __setNativeLoadCore(loadCore);
    await import("../index");
    const { default: getStorybook, sherloAnnotation } = await import("../getStorybook");
    const Entry = getStorybook(view);
    let screen!: ReturnType<typeof create>;
    await act(async () => {
      screen = create(createElement(Entry));
    });

    expect(screen.root.findAllByType(PersonsStorybook), name).toHaveLength(1);
    expect(installedHost(), name).toBeUndefined();
    // Sherlo's features are off: a core of an unknown seam is asked for nothing at all.
    expect((global_.__SHERLO_CORE__ as CoreOnTheGlobal | undefined)?.calls ?? [], name).toEqual([]);

    // The story the person picks gets its own mocks, and the next one gets its own.
    const { createMockable, clearMocks } = await import("../mocking");
    const { recordStorybookFacts } = await import("../storybook");
    const importPath = "./src/Switch.stories.tsx";
    const entry = (storyName: string) => ({
      id: `mocking-switch--${storyName.toLowerCase()}`,
      title: "Mocking/Switch",
      name: storyName,
      importPath,
    });
    const mocking = (label: string) => ({
      parameters: { sherlo: { mocks: { "pkg/switch": { label } } } },
    });
    recordStorybookFacts({
      storyIndex: {
        "mocking-switch--first": entry("First"),
        "mocking-switch--second": entry("Second"),
      },
      storyFiles: {
        [importPath]: {
          default: { title: "Mocking/Switch" },
          First: mocking("first-mock"),
          Second: mocking("second-mock"),
        },
      },
      previewAnnotations: [],
    });
    const mockable = createMockable("pkg/switch", { label: "real-switch" });
    const Story = () => createElement("Story", { label: mockable.label });
    const picked = (id: string) => sherloAnnotation.decorators[0](Story, { id }) as ReactElement;
    await act(async () => {
      screen.update(picked("mocking-switch--first"));
    });
    await vi.waitFor(() => expect(mockable.label, name).toBe("first-mock"));
    await act(async () => {
      screen.update(picked("mocking-switch--second"));
    });
    await vi.waitFor(() =>
      expect(screen.root.findByType("Story" as never).props.label, name).toBe("second-mock"),
    );
    await act(async () => screen.unmount());
    clearMocks();

    // A run on the same phone fails the check, saying why.
    __resetSealedCoreNative();
    await launch("testing");
    __setNativeLoadCore(loadCore);
    const { default: checkSdkCompatibility } = await import("../checkSdkCompatibility");

    expect(checkSdkCompatibility(), name).toBe(false);
    expect(__getNativeErrors(), name).toContainEqual([
      "ERROR_SDK_COMPATIBILITY",
      expect.stringContaining(why),
    ]);
    expect(installedHost(), name).toBeUndefined();
    __resetSealedCoreNative();
  }
});

it("testing mode reports which core ran or that none did, and other modes report nothing", async () => {
  // The runner never answers here, so the SDK's wait for it never ends.
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});

  await launch("testing");
  __setNativeLoadCore(() =>
    nativePickOf(fakeSealedCoreSource(SEAM), "override", FAKE_CORE_VERSION),
  );
  await import("../index");
  (await import("../coreLoading")).getSealedCore();
  installedHost()!.runner.send({ action: "START", snapshots: [] });
  await vi.advanceTimersByTimeAsync(0);

  expect(__getSentMessages().find((message) => message.action === "START")?.core).toEqual({
    origin: "override",
    version: FAKE_CORE_VERSION,
    cVersion: "1.4.0",
  });

  await launch("testing");
  __setNativeLoadCore(() => nativePickOf(null));
  const withNone = await import("../coreLoading");
  expect(withNone.getSealedCore()).toBeNull();
  expect(withNone.reportWhichCoreRan()).toEqual({
    origin: "none",
    version: null,
    cVersion: "1.4.0",
  });
  __resetSealedCoreNative();

  for (const mode of ["default", "storybook"] as const) {
    await launch(mode);
    await import("../index");
    const { getSealedCore, reportWhichCoreRan } = await import("../coreLoading");
    getSealedCore();
    installedHost()!.runner.send({ action: "START", snapshots: [] });
    await vi.advanceTimersByTimeAsync(0);

    expect(reportWhichCoreRan(), mode).toBeUndefined();
    const start = __getSentMessages().find((message) => message.action === "START");
    expect(start, mode).toBeDefined();
    expect(start, mode).not.toHaveProperty("core");
  }
});

it("the line goes only through native: bundler code dials its bundler, a file bundle with no launch address dials nothing", async () => {
  const openedSockets = vi.fn();
  vi.stubGlobal("WebSocket", openedSockets);

  await launch("testing", { bundler: true });
  const { startTheLine, send, onMessage } = await import("../connection");
  const { RunnerBridge } = await import("../helpers");
  startTheLine();
  startTheLine();
  send({ action: "STORYBOOK_LOADED" });
  const heard: unknown[] = [];
  const stopHearing = onMessage((message) => heard.push(message));
  const story = {
    action: "story" as const,
    storyId: "components-button--primary",
    requestId: "req-1",
    parameters: {},
  };
  __emitMessageFromTheConnection(story);
  stopHearing();

  expect(__getDialedAddresses()).toEqual(["ws://localhost:8081/sherlo/line"]);
  expect(heard).toEqual([story]);

  // The core's own send goes over the same line and resolves with the answer it brings.
  const answer = RunnerBridge.send({
    action: "REQUEST_SNAPSHOT",
    storyId: "components-button--primary",
    requestId: "req-1",
  });
  const scroll = { action: "scroll", requestId: "req-1", scrollIndex: 1, offsetPx: 700 };
  __emitMessageFromTheConnection(scroll);
  await expect(answer).resolves.toEqual(scroll);
  expect(actionsSent().filter((action) => action !== "log")).toEqual([
    "hello",
    "STORYBOOK_LOADED",
    "REQUEST_SNAPSHOT",
  ]);

  await launch("testing");
  (await import("../connection")).startTheLine();
  expect(__getDialedAddresses()).toEqual([]);
  expect(openedSockets).not.toHaveBeenCalled();
});

it("every connection opens with hello, an early refusal is queued, and outside testing no story or error is sent", async () => {
  await launch("testing", { bundler: true });
  const { startTheLine, send } = await import("../connection");
  const refusal = { action: "log" as const, line: "refused: GET https://launch.example/a" };
  send(refusal);
  expect(actionsSent()).toEqual([]);

  startTheLine();

  expect(__getSentMessages()[0]).toEqual({
    action: "hello",
    protocolVersion: SHERLO_PROTOCOL_VERSION,
    nativeVersion: "3.0.0",
    jsVersion: JS_MODULE_VERSION,
  });
  expect(__getSentMessages()).toContainEqual(refusal);
  // Native code keeps the hello for every connection it opens, so it must have it before the dial.
  const asked = __getPhoneCalls().map(([name]) => name);
  expect(asked.indexOf("sendMessage")).toBeLessThan(asked.indexOf("dialBundler"));

  for (const mode of ["default", "storybook"] as const) {
    await launch(mode);
    await import("../index");
    (await import("../helpers")).RunnerBridge.log("a line a story formed");

    expect(actionsSent(), mode).toEqual(["hello"]);
  }

  // CONTROL: the same app in testing mode sends its log line and its load events.
  await launch("testing");
  await import("../index");
  (await import("../helpers")).RunnerBridge.log("a line a story formed");
  expect(actionsSent()).toEqual(["hello", "log", "JS_EVAL_COMPLETE", "log"]);
});

it("the seam and protocol numbers agree on every side, and code shrinking keeps what native needs", () => {
  const sourceOf = (file: string) => fs.readFileSync(path.join(SDK_ROOT, file), "utf8");
  const javaDir = "android/src/main/java/io/sherlo/storybookreactnative";
  const numberIn = (file: string, name: string) =>
    Number(new RegExp(`\\b${name}\\s*=\\s*(\\d+)\\s*;`).exec(sourceOf(file))?.[1]);
  const seam = seamTheSdkSpeaksIn(SDK_ROOT);

  expect({
    javaScript: seam,
    android: numberIn(`${javaDir}/SherloCoreLoader.java`, "SUPPORTED_SEAM"),
    ios: numberIn("ios/SherloCoreLoader.m", "SUPPORTED_SEAM"),
  }).toEqual({ javaScript: seam, android: seam, ios: seam });

  const { PROTOCOL_VERSION } = require(path.join(SDK_ROOT, "metro", "sherloLine.js"));
  expect({
    lineServer: PROTOCOL_VERSION,
    android: numberIn(`${javaDir}/SherloSocket.java`, "SHERLO_PROTOCOL_VERSION"),
    ios: numberIn("ios/SherloLine.h", "SHERLO_PROTOCOL_VERSION"),
  }).toEqual({
    lineServer: SHERLO_PROTOCOL_VERSION,
    android: SHERLO_PROTOCOL_VERSION,
    ios: SHERLO_PROTOCOL_VERSION,
  });

  const nativeMethods = [
    ...sourceOf(`${javaDir}/CompiledCore.java`).matchAll(/\bnative\s+[\w[\]<>]+\s+(\w+)\s*\(/g),
  ].map((match) => match[1]);
  expect(nativeMethods.length).toBeGreaterThan(0);
  expect([...COMPILED_CORE_NATIVE_METHODS].sort()).toEqual(nativeMethods.sort());

  const consumerRules = sourceOf("android/consumer-rules.pro");
  expect(consumerRules).toContain(COMPILED_CORE_R8_KEEP_RULE);
  expect(consumerRules).toMatch(/CatalystInstanceImpl[^}]*mJSExceptionHandler/);
  expect(sourceOf("android/build.gradle")).toContain("consumerProguardFiles 'consumer-rules.pro'");
});

it("the app logs a line when it dials, says hello and loses the line", async () => {
  const logged = vi.spyOn(console, "log").mockImplementation(() => {});
  await launch("testing", { bundler: true });
  const { startTheLine, sendAndAwaitAnswer } = await import("../connection");

  startTheLine();
  __emitMessageFromTheConnection({ action: "story", storyId: "secret-id", requestId: "r" });
  vi.useFakeTimers();
  const wait = sendAndAwaitAnswer({ action: "STORYBOOK_LOADED" }, "story", 500);
  const rejected = wait.catch(() => "rejected");
  await vi.advanceTimersByTimeAsync(500);
  await rejected;

  const lines = logged.mock.calls.map((call) => String(call[0]));
  for (const said of [
    "dials ws://localhost:8081",
    "sent its hello",
    "answered: story",
    "brought no story within 500ms",
  ]) {
    expect(lines.filter((line) => line.includes(said))).toEqual([
      expect.stringMatching(/^@sherlo\/react-native-storybook: the bundler line /),
    ]);
  }
  // A line holds the address, an action name or a wait's length, never a message's body.
  expect(lines.join("\n")).not.toContain("secret-id");
});
