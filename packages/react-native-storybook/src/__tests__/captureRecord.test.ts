// What a capture records about the app: the errors it logged, the mock rules it had, why it
// crashed, what it drew, and what it answers the bundler's line while it waits for a capture.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __emitMessageFromTheConnection,
  __getPhoneCalls,
  __getSentMessages,
  __resetConnection,
  __resetPhone,
  __setPhone,
  PhoneSetup,
} from "./__mocks__/react-native";

const realConsoleError = console.error;
const realConsoleLog = console.log;

afterEach(() => {
  console.error = realConsoleError;
  console.log = realConsoleLog;
  __resetPhone();
  __resetConnection();
  delete (globalThis as { __sherloDeclaredImports?: unknown }).__sherloDeclaredImports;
  delete (globalThis as { __SHERLO_CODE_STAMP__?: unknown }).__SHERLO_CODE_STAMP__;
});

/** The SDK freshly loaded on a phone in testing mode, with what the sealed core is handed. */
async function sdk(setup: PhoneSetup = {}) {
  __resetPhone();
  __setPhone({ ...setup, constants: { mode: "testing", ...setup.constants } });
  vi.resetModules();
  await import("../index");
  return (globalThis as any).__SHERLO_CORE__.installedWith;
}

/** What the record holds of the errors the app logged, after `lines` went to console.error. */
async function loggedBy(lines: unknown[][], starts = 1) {
  const sink = vi.fn();
  console.error = sink;
  const host = await sdk();
  const { startKeepingLoggedErrors } = await import("../loggedErrors");
  for (let start = 0; start < starts; start++) startKeepingLoggedErrors();
  sink.mockClear();
  for (const line of lines) console.error(...line);
  console.error = realConsoleError;
  return { record: host.loggedErrors(), sink };
}

const once = (message: string) => ({ message, times: 1 });

/** The lines a scene logs about its own fakes, which the app delivers but never counts as errors. */
const partialReadLine = (field: string) =>
  `A scene read "${field}" of a partial object, and the scene does not name it. Add it to the partial.`;
const UNUSED_FAKE_LINE = "The fake of pkg/analytics was never used, declared in shared setup.";

const apolloLink = (data: string) =>
  `An error occurred! For more details, see the full error text at https://go.apollo.dev/c/err#${data}`;
const linkTo = (data: object) =>
  `https://go.apollo.dev/c/err#${encodeURIComponent(JSON.stringify(data))}`;

describe("what a capture records", () => {
  it("logged errors are kept as distinct messages with counts, at most five", async () => {
    const repeats = await loggedBy(
      ["same", "same", "b", "c", "d", "e", "f", "g", "h"].map((line) => [line]),
    );
    expect(repeats.record).toEqual({
      messages: [{ message: "same", times: 2 }, once("b"), once("c"), once("d"), once("e")],
      moreLeftOut: 3,
    });
    // The app's own logging is unchanged: every call still reaches what was there before.
    expect(repeats.sink).toHaveBeenCalledTimes(9);

    const fakeLines = [...["a", "b", "c", "d", "e", "f"].map(partialReadLine), UNUSED_FAKE_LINE];
    const withFakes = await loggedBy(
      [...fakeLines.slice(0, 6), "Network request failed", fakeLines[6]].map((line) => [line]),
    );
    expect(withFakes.record).toEqual({
      messages: [once("Network request failed"), ...fakeLines.map(once)],
      moreLeftOut: 0,
    });

    const firstArgumentOnly = await loggedBy([
      [new TypeError("no token"), "second argument is never kept"],
      ["  first line  \nsecond line"],
      ["x".repeat(250)],
      [{ body: "secret request body" }],
      [42],
      [],
      ["@sherlo/react-native-storybook: its own line"],
      ["Sherlo: its own line"],
    ]);
    expect(firstArgumentOnly.record).toEqual({
      messages: [once("TypeError: no token"), once("first line"), once("x".repeat(200))],
      moreLeftOut: 0,
    });

    const valid = { version: "3.12.7", message: 5, args: ["Query", "name"] };
    const noCode = `see ${linkTo({ version: "3.12.7", args: ["a"] })}`;
    const noArgs = `see ${linkTo({ version: "3.12.7", message: 5 })}`;
    const notDecoding = apolloLink("%7Bnot-json");
    const apollo = await loggedBy([
      [
        apolloLink(
          encodeURIComponent(JSON.stringify({ message: 12, args: ["Account", "displayName", 7] })),
        ),
      ],
      [notDecoding],
      [`Cache miss, see ${linkTo(valid)}`],
      // Only the first line is read.
      [`Foo failed\n see ${linkTo(valid)}`],
      [noCode],
    ]);
    expect(apollo.record.messages.map((entry: { message: string }) => entry.message)).toEqual([
      "Apollo Client error 12: Account, displayName, 7",
      notDecoding.slice(0, 200),
      "Apollo Client error 5: Query, name",
      "Foo failed",
      noCode,
    ]);

    const long = await loggedBy([
      [noArgs],
      [`see ${linkTo({ message: 9, args: ["x".repeat(300)] })}`],
    ]);
    expect(long.record.messages.map((entry: { message: string }) => entry.message)).toEqual([
      noArgs,
      `Apollo Client error 9: ${"x".repeat(300)}`.slice(0, 200),
    ]);

    // Starting the keeping twice wraps console.error once.
    const wrappedOnce = await loggedBy([["once"]], 2);
    expect(wrappedOnce.record.messages).toEqual([once("once")]);
  });

  it("the record proves the mock rules were installed and lists the ones never matched", async () => {
    const host = await sdk();
    const { mockRequest } = await import("../index");
    const { activateSceneMocks } = await import("../storyMocks");
    const nothing = { installed: false, modules: 0, requests: 0, sockets: 0 };
    expect(host.rulesInstalledProof("honesty--default")).toEqual(nothing);

    activateSceneMocks(
      "honesty--default",
      [
        {
          mocks: [
            mockRequest({ method: "GET", url: "https://a.invalid/used" }, {}),
            mockRequest({ method: "GET", url: "https://a.invalid/spare" }, {}),
            mockRequest.socket({ url: "wss://a.invalid/live" }, "pending"),
          ],
          origin: "scene file",
        },
      ],
      "./src/honesty.scenes.tsx",
    );

    expect(host.rulesInstalledProof("honesty--default")).toEqual({
      installed: true,
      modules: 0,
      requests: 2,
      sockets: 1,
    });
    expect(host.rulesInstalledProof("another--story").installed).toBe(false);

    await fetch("https://a.invalid/used");
    expect(host.rulesNeverMatched()).toEqual([
      "GET https://a.invalid/spare",
      "WS wss://a.invalid/live",
    ]);
    const { clearMocks, clearNetworkMocks } = await import("../mocking");
    clearNetworkMocks();
    clearMocks();
  });

  it("a crashed record carries its cause", async () => {
    const host = await sdk();
    const { recordStoryError } = await import("../storyErrors");
    expect(host.causeOfCrash("honesty--default")).toMatchObject({ name: "AppCrashed" });
    expect(host.causeOfCrash("honesty--default").message).not.toBe("");
    expect(host.threwOf("honesty--default")).toBeUndefined();

    recordStoryError("honesty--default", {
      name: "RangeError",
      message: "too deep",
      stack: "at somewhere",
      componentStack: "",
    });

    expect(host.causeOfCrash("honesty--default")).toMatchObject({
      name: "RangeError",
      message: "too deep",
    });
    expect(host.threwOf("honesty--default")).toEqual({
      name: "RangeError",
      message: "too deep",
      topFrames: ["at somewhere"],
    });
  });

  it("an asset the bundler serves counts as a local image", async () => {
    const host = await sdk();
    const { NativeModules } = await import("react-native");
    try {
      NativeModules.SourceCode = { scriptURL: "http://192.168.1.5:8081/index.bundle?platform=ios" };
      expect(
        host.isBundlerAssetUrl("http://192.168.1.5:8081/assets/src/logo.png?platform=ios"),
      ).toBe(true);
      expect(host.isBundlerAssetUrl("https://cdn.example.com/assets/logo.png")).toBe(false);

      // An app running code built into it has no bundler to serve an asset.
      NativeModules.SourceCode = { scriptURL: "file:///app/main.jsbundle" };
      expect(host.isBundlerAssetUrl("http://192.168.1.5:8081/assets/src/logo.png")).toBe(false);
    } finally {
      delete NativeModules.SourceCode;
    }
  });

  it("the React DevTools socket is not app traffic", async () => {
    const { isReactDevToolsAddress } = await import("../developmentTraffic");
    expect(
      [
        ["localhost", 8097],
        ["10.0.2.2", 8097],
        ["localhost", 8098],
        ["api.example", 8097],
      ].map(([host, port]) => isReactDevToolsAddress(host as string, port as number)),
    ).toEqual([true, true, false, false]);
  });

  it("the app reports its code stamp, first render and views", async () => {
    vi.resetModules();
    const metadata = await import("../appMetadata");
    const { codeStampOfThisApp, collectAppMetadata, providerFirstRenderedAt } = metadata;
    const viewsWith = (tag: number, className: string, texts: string[]) => ({
      viewProps: { [tag]: { className } },
      texts,
      generations: [],
    });
    const views = viewsWith(5, "RCTText", ["Primary"]);
    const laterViews = viewsWith(7, "RCTView", []);

    // Code built into the app carries no stamp; the bundler's launch entry sets one.
    expect(codeStampOfThisApp()).toBeUndefined();
    (globalThis as { __SHERLO_CODE_STAMP__?: unknown }).__SHERLO_CODE_STAMP__ = "a1b2c3d4";
    expect(codeStampOfThisApp()).toBe("a1b2c3d4");

    expect(providerFirstRenderedAt()).toBeUndefined();
    expect(collectAppMetadata()).toBeUndefined();
    metadata.rememberAppMetadataCollector(() => views);
    const firstRender = providerFirstRenderedAt();
    expect(firstRender).toEqual(expect.any(Number));
    expect(collectAppMetadata()).toEqual(views);

    // The reading follows the app on screen, while the first render stays the first one.
    metadata.rememberAppMetadataCollector(() => laterViews);
    expect(collectAppMetadata()).toEqual(laterViews);
    metadata.rememberAppMetadataCollector(undefined);
    expect(collectAppMetadata()).toBeUndefined();
    expect(providerFirstRenderedAt()).toBe(firstRender);
  });

  it("scroll asks are answered only once capturing has started", async () => {
    const frame = { x: 0, y: 80, width: 400, height: 700 };
    const moved = {
      reachedBottom: false,
      appliedIndex: 2,
      appliedOffsetPx: 700,
      viewportPx: 700,
      contentPx: 2100,
    };
    await sdk({
      methods: {
        isScrollable: async () => ({ scrollable: true, scrollViewFrame: frame }),
        scrollToCheckpoint: async () => moved,
      },
    });
    const { startCaptureTransport, stopCaptureTransport } = await import("../captureTransport");
    const ask = async (message: Record<string, unknown>) => {
      __emitMessageFromTheConnection(message);
      await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
      await Promise.resolve();
    };

    const answers = () => __getSentMessages().filter(({ action }) => action === "scroll-answer");
    await ask({ action: "is-scrollable", askId: "a0" });
    expect(answers()).toEqual([]);

    const start = {
      channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } as never,
      capture: { waitForACapture: vi.fn() },
    };
    startCaptureTransport(start);
    // A second start does not answer twice.
    startCaptureTransport(start);
    await ask({ action: "is-scrollable", askId: "a1" });
    await ask({ action: "scroll-to", askId: "a2", index: 2, offset: 350, maxIndex: 20 });

    await vi.waitFor(() =>
      expect(answers()).toEqual([
        { action: "scroll-answer", askId: "a1", scrollable: true, scrollViewFrame: frame },
        { action: "scroll-answer", askId: "a2", ...moved },
      ]),
    );
    expect(__getPhoneCalls()).toContainEqual(["scrollToCheckpoint", [2, 350, 20]]);
    stopCaptureTransport();
  });

  it("one edit notice restarts JavaScript once", async () => {
    const logged = vi.fn();
    await sdk({ methods: { reloadJavaScript: () => {} } });
    console.log = logged;
    const { startCaptureTransport, stopCaptureTransport } = await import("../captureTransport");
    const reloads = () => __getPhoneCalls().filter(([name]) => name === "reloadJavaScript").length;
    const start = {
      channel: { on: vi.fn(), off: vi.fn(), emit: vi.fn() } as never,
      capture: { waitForACapture: vi.fn() },
    };
    const edit = { action: "reload-after-edit", sceneId: "inbox--full" };
    startCaptureTransport(start);
    startCaptureTransport(start);

    __emitMessageFromTheConnection({ action: "captureInstruction" });
    expect(reloads()).toBe(0);
    __emitMessageFromTheConnection(edit);
    expect(reloads()).toBe(1);
    expect(logged).toHaveBeenCalledWith(
      "@sherlo/react-native-storybook: the bundler line scene inbox--full reloaded after an edit",
    );

    stopCaptureTransport();
    __emitMessageFromTheConnection(edit);
    expect(reloads()).toBe(1);
  });
});
