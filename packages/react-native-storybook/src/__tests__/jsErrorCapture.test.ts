/**
 * Unit tests for JS error capture logic.
 *
 * Two complementary capture paths in metro/polyfill.js:
 * 1. ErrorUtils.setGlobalHandler - deferred via Promise.resolve().then() so it
 *    chains OVER ExceptionsManager rather than being overwritten by it.
 * 2. __d wrap - wraps every module factory; catches nested module-eval throws that
 *    bypass ErrorUtils because Metro's _$$_REQUIRE local ref skips global.__r.
 *
 * Both paths share a reportToNative helper gated by __sherloFirstErrorReported.
 */
import * as fs from "fs";
import * as path from "path";
import { normalizeStack } from "../normalizeStack";

const POLYFILL_PATH = path.join(__dirname, "../../metro/polyfill.js");
const polyfillSource = fs.readFileSync(POLYFILL_PATH, "utf8");

function runPolyfill(fakeGlobal: Record<string, any>) {
  // eslint-disable-next-line no-new-func
  const fn = new Function("global", `"use strict";\n${polyfillSource}`);
  fn(fakeGlobal);
}

function makeNativeModule(reportEarlyJsError?: ReturnType<typeof vi.fn>) {
  return { reportEarlyJsError: reportEarlyJsError ?? vi.fn() };
}

/**
 * Build a fake global whose ErrorUtils properly stores/retrieves the handler,
 * so the __sherlo idempotency check (existing.__sherlo) works correctly.
 */
function buildFakeGlobal(
  nm?: ReturnType<typeof makeNativeModule>,
  prevHandler?: (error: Error, isFatal: boolean) => void,
): Record<string, any> {
  let _storedHandler: ((error: Error, isFatal: boolean) => void) | null = prevHandler ?? null;
  const setGlobalHandler = vi.fn((h: (error: Error, isFatal: boolean) => void) => {
    _storedHandler = h;
  });
  const getGlobalHandler = vi.fn(() => _storedHandler);
  return {
    ErrorUtils: {
      setGlobalHandler,
      getGlobalHandler,
    },
    __turboModuleProxy: nm
      ? vi.fn((name: string) => (name === "SherloModule" ? nm : null))
      : undefined,
    _setGlobalHandler: setGlobalHandler,
    _getGlobalHandler: getGlobalHandler,
  };
}

function buildFakeGlobalWithD(
  nm?: ReturnType<typeof makeNativeModule>,
  prevHandler?: (error: Error, isFatal: boolean) => void,
): Record<string, any> {
  const fakeGlobal = buildFakeGlobal(nm, prevHandler);
  const originalD = vi.fn();
  fakeGlobal.__d = originalD;
  fakeGlobal._originalD = originalD;
  return fakeGlobal;
}

function getInstalledHandler(
  fakeGlobal: Record<string, any>,
): (error: Error, isFatal: boolean) => void {
  const calls = fakeGlobal._setGlobalHandler.mock.calls;
  if (!calls.length) throw new Error("setGlobalHandler was never called");
  return calls[calls.length - 1][0];
}

function callWrappedFactory(
  fakeGlobal: Record<string, any>,
  callIndex = 0,
): (...args: any[]) => any {
  const wrappedFactory = fakeGlobal._originalD.mock.calls[callIndex][0];
  return (...args: any[]) =>
    wrappedFactory(
      {},
      () => {},
      () => {},
      () => {},
      {},
      {},
      args[0] ?? [],
    );
}

// ---------------------------------------------------------------------------
// Tests: metro/polyfill.js - ErrorUtils.setGlobalHandler
// ---------------------------------------------------------------------------
// NOTE: The handler install is now deferred via Promise.resolve().then() so it
// chains over ExceptionsManager (which installs its handler synchronously and
// would overwrite an early-installed sherlo handler). Tests must await a
// microtask tick after runPolyfill() for the install to fire.

describe("metro/polyfill.js - ErrorUtils.setGlobalHandler", () => {
  it("installs handler when ErrorUtils is available", async () => {
    const fakeGlobal = buildFakeGlobal();
    runPolyfill(fakeGlobal);
    await Promise.resolve(); // flush deferred installSherloErrorUtilsHandler
    expect(fakeGlobal._setGlobalHandler).toHaveBeenCalledOnce();
  });

  it("is idempotent - skips install when handler is already sherlo-wrapped", async () => {
    const existingHandler = vi.fn() as ReturnType<typeof vi.fn> & { __sherlo?: boolean };
    existingHandler.__sherlo = true; // simulate already-wrapped handler
    const fakeGlobal = buildFakeGlobal(undefined, existingHandler as any);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    // installSherloErrorUtilsHandler sees existing.__sherlo === true and skips
    expect(fakeGlobal._setGlobalHandler).not.toHaveBeenCalled();
  });

  it("skips installation when ErrorUtils is absent", async () => {
    const fakeGlobal: Record<string, any> = {};
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    // no setGlobalHandler exists - just shouldn't throw
  });

  it("calls reportEarlyJsError on the turbo proxy when an error fires", async () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobal(nm);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("boom"), true);
    expect(reportFn).toHaveBeenCalledOnce();
    expect(reportFn).toHaveBeenCalledWith("Error", "boom", expect.any(String));
  });

  it("passes error name, message, and stack to reportEarlyJsError", async () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobal(nm);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new TypeError("bad type"), false);
    expect(reportFn).toHaveBeenCalledWith("TypeError", "bad type", expect.any(String));
  });

  it("chains to previous handler after reporting", async () => {
    const prevHandler = vi.fn();
    const nm = makeNativeModule();
    const fakeGlobal = buildFakeGlobal(nm, prevHandler);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    const err = new Error("test");
    handler(err, false);
    expect(prevHandler).toHaveBeenCalledOnce();
    expect(prevHandler).toHaveBeenCalledWith(err, false);
  });

  it("does not throw if SherloModule is unavailable", async () => {
    const fakeGlobal = buildFakeGlobal(); // no nm, no __turboModuleProxy
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    expect(() => handler(new Error("test"), false)).not.toThrow();
  });

  it("does not throw if reportEarlyJsError itself throws", async () => {
    const nm = makeNativeModule(
      vi.fn(() => {
        throw new Error("native exploded");
      }),
    );
    const fakeGlobal = buildFakeGlobal(nm);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    expect(() => handler(new Error("test"), false)).not.toThrow();
  });

  it("falls back to nativeModuleProxy when __turboModuleProxy is absent", async () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobal();
    delete fakeGlobal.__turboModuleProxy;
    fakeGlobal.nativeModuleProxy = { SherloModule: nm };
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("native fallback"), false);
    expect(reportFn).toHaveBeenCalledOnce();
  });

  it("only reports the first error to native - subsequent calls skip reportEarlyJsError", async () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobal(nm);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("first error"), true);
    handler(new Error("cascade error"), true);
    expect(reportFn).toHaveBeenCalledOnce();
  });

  it("chains to prevHandler for both first and cascade errors", async () => {
    const prevHandler = vi.fn();
    const nm = makeNativeModule();
    const fakeGlobal = buildFakeGlobal(nm, prevHandler);
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("first"), false);
    handler(new Error("cascade"), false);
    expect(prevHandler).toHaveBeenCalledTimes(2);
  });

  it("calls reportEarlyJsError regardless of __sherloRuntimeMode_v1 - production gate is on the native side", async () => {
    const reportFn = vi.fn();
    const prevHandler = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobal(nm, prevHandler);
    fakeGlobal.__sherloRuntimeMode_v1 = "default";
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("prod error"), false);
    expect(reportFn).toHaveBeenCalledOnce();
    expect(prevHandler).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// Tests: metro/polyfill.js - __d wrap
// ---------------------------------------------------------------------------

describe("metro/polyfill.js - __d wrap", () => {
  it("wraps __d when present", () => {
    const fakeGlobal = buildFakeGlobalWithD();
    const original = fakeGlobal.__d;
    runPolyfill(fakeGlobal);
    expect(fakeGlobal.__d).not.toBe(original);
    expect(fakeGlobal.__sherloDefineWrapped).toBe(true);
  });

  it("is idempotent - skips re-wrap when __sherloDefineWrapped is already set", () => {
    const fakeGlobal = buildFakeGlobalWithD();
    fakeGlobal.__sherloDefineWrapped = true;
    const original = fakeGlobal.__d;
    runPolyfill(fakeGlobal);
    expect(fakeGlobal.__d).toBe(original);
  });

  it("does not wrap when __d is absent", () => {
    const fakeGlobal = buildFakeGlobal();
    runPolyfill(fakeGlobal);
    expect(fakeGlobal.__sherloDefineWrapped).toBeUndefined();
  });

  it("wrapped factory passes through to original factory on success", () => {
    const fakeGlobal = buildFakeGlobalWithD();
    const factoryReturn = { foo: "bar" };
    const factory = vi.fn(() => factoryReturn);
    runPolyfill(fakeGlobal);
    fakeGlobal.__d(factory, 1, []);
    expect(fakeGlobal._originalD).toHaveBeenCalledOnce();
    const invoke = callWrappedFactory(fakeGlobal);
    const result = invoke();
    expect(factory).toHaveBeenCalledOnce();
    expect(result).toBe(factoryReturn);
  });

  it("wrapped factory captures error, reports to native, and rethrows", () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobalWithD(nm);
    const err = new Error("module crash");
    const factory = vi.fn(() => {
      throw err;
    });
    runPolyfill(fakeGlobal);
    fakeGlobal.__d(factory, 1, []);
    const invoke = callWrappedFactory(fakeGlobal);
    expect(() => invoke()).toThrow("module crash");
    expect(reportFn).toHaveBeenCalledOnce();
    expect(reportFn).toHaveBeenCalledWith("Error", "module crash", expect.any(String));
  });

  it("only reports the first error - __sherloFirstErrorReported gates __d path", () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobalWithD(nm);
    const factory = vi.fn(() => {
      throw new Error("boom");
    });
    runPolyfill(fakeGlobal);
    fakeGlobal.__d(factory, 1, []);
    fakeGlobal.__d(factory, 2, []);
    const invoke1 = callWrappedFactory(fakeGlobal, 0);
    const invoke2 = callWrappedFactory(fakeGlobal, 1);
    expect(() => invoke1()).toThrow();
    expect(() => invoke2()).toThrow();
    expect(reportFn).toHaveBeenCalledOnce();
  });

  it("__sherloFirstErrorReported flag is shared - __d error prevents duplicate from ErrorUtils path", async () => {
    const reportFn = vi.fn();
    const nm = makeNativeModule(reportFn);
    const fakeGlobal = buildFakeGlobalWithD(nm);
    const err = new Error("transitive crash");
    const factory = vi.fn(() => {
      throw err;
    });
    runPolyfill(fakeGlobal);
    await Promise.resolve(); // flush installSherloErrorUtilsHandler
    fakeGlobal.__d(factory, 1, []);
    const invoke = callWrappedFactory(fakeGlobal);
    // __d fires first
    expect(() => invoke()).toThrow();
    expect(reportFn).toHaveBeenCalledOnce();
    // ErrorUtils path fires for same error (rethrown by __d)
    const handler = getInstalledHandler(fakeGlobal);
    handler(err, true);
    expect(reportFn).toHaveBeenCalledOnce(); // still once - flag blocks duplicate
  });
});

// ---------------------------------------------------------------------------
// Tests: metro/polyfill.js - getSherloNativeModule (native module resolution)
// ---------------------------------------------------------------------------
// A third fallback (global.__r('react-native')) used to exist here. Metro's
// string-to-moduleId resolution only runs under __DEV__, so in release builds - the
// only mode this polyfill's capture logic is active in - the fallback always missed
// and fell through to Metro's guardedLoadModule calling ErrorUtils.reportFatalError(),
// risking a recursive re-entry into this same reporting path. It was removed as dead
// (and risky) code; these tests guard against it being reintroduced.

describe("metro/polyfill.js - getSherloNativeModule", () => {
  it("does not fall back to global.__r - removed release-mode dead code", async () => {
    const reportFn = vi.fn();
    const fakeGlobal = buildFakeGlobal();
    // No __turboModuleProxy, no nativeModuleProxy - only a legacy global.__r is present.
    fakeGlobal.__r = vi.fn((name: string) => {
      if (name === "react-native") {
        return { NativeModules: { SherloModule: { reportEarlyJsError: reportFn } } };
      }
      return null;
    });
    runPolyfill(fakeGlobal);
    await Promise.resolve();
    const handler = getInstalledHandler(fakeGlobal);
    handler(new Error("boom"), true);
    expect(reportFn).not.toHaveBeenCalled();
    expect(fakeGlobal.__r).not.toHaveBeenCalledWith("react-native");
  });

  it("source no longer calls global.__r(...) for native module resolution", () => {
    // Only asserts the removed call form (the fallback used to assign its result to
    // `rn`) - explanatory comments elsewhere in the file legitimately mention
    // "global.__r(" as prose and should not trip this regression guard.
    expect(polyfillSource).not.toMatch(/[=]\s*global\.__r\(/);
  });
});

// ---------------------------------------------------------------------------
// Tests: metro/polyfill.js - the root error boundary's report
// ---------------------------------------------------------------------------
// In testing mode the polyfill wraps the app's root component in an error boundary. What that
// boundary catches goes to the runner over the app's connection, through native code's
// sendMessage, as the JS_ERROR message the seam types: the polyfill writes no file.

describe("metro/polyfill.js - the root error boundary", () => {
  /** As much of React as the boundary uses: elements as plain objects, a Component to extend. */
  const fakeReact = {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({
      type,
      props,
      children,
    }),
    Component: function Component(this: { props: unknown }, props: unknown) {
      this.props = props;
    },
  };

  /** Run the polyfill in testing mode, register an app, and hand back its root error boundary. */
  function rootErrorBoundaryOfAnApp(nativeModule: Record<string, unknown>) {
    const fakeGlobal = buildFakeGlobalWithD(nativeModule as never);
    runPolyfill(fakeGlobal);

    /** Define one module through the wrapped __d, and load it with `exports` as its exports. */
    function loadModule(factory: (exports: Record<string, unknown>) => void, exports: object) {
      fakeGlobal.__d((...factoryArgs: any[]) => factory(factoryArgs[5]), 0, []);
      const wrappedFactory = fakeGlobal._originalD.mock.calls.at(-1)[0];
      wrappedFactory(
        {},
        () => {},
        () => {},
        () => {},
        {},
        exports,
        [],
      );
    }

    // Two modules load: React, then React Native's AppRegistry, which the polyfill patches.
    const registerComponent = vi.fn();
    const appRegistry = { registerComponent };
    loadModule(() => {}, fakeReact);
    loadModule((exports) => {
      exports.AppRegistry = appRegistry;
    }, {});

    appRegistry.registerComponent("App", () => function App() {});
    const rootComponentProvider = registerComponent.mock.calls[0][1];
    const RootOfTheApp = rootComponentProvider();
    const ErrorBoundary = RootOfTheApp({}).type;
    return new ErrorBoundary({});
  }

  it("sends what it caught as a JS_ERROR message through native code, and writes no file", () => {
    const sendMessage = vi.fn();
    const appendFile = vi.fn();
    const boundary = rootErrorBoundaryOfAnApp({
      getSherloConstants: () => ({ mode: "testing" }),
      sendMessage,
      appendFile,
    });

    const thrown = new TypeError("the root threw");
    boundary.componentDidCatch(thrown, {});

    expect(sendMessage).toHaveBeenCalledOnce();
    expect(JSON.parse(sendMessage.mock.calls[0][0])).toEqual({
      action: "JS_ERROR",
      data: {
        name: "TypeError",
        message: "the root threw",
        stack: thrown.stack,
        componentStack: "",
      },
    });
    expect(appendFile).not.toHaveBeenCalled();
  });

  it("names no Sherlo file", () => {
    expect(polyfillSource).not.toMatch(/\.sherlo['"]/);
    expect(polyfillSource).not.toMatch(/appendFile\(/);
  });
});

// ---------------------------------------------------------------------------
// Tests: android/consumer-rules.pro - CatalystInstanceImpl.mJSExceptionHandler
// R8 protection
// ---------------------------------------------------------------------------
// SherloInitProvider.wrapCatalystJsExceptionHandler reflects into
// CatalystInstanceImpl.mJSExceptionHandler by literal field name at runtime to install
// the primary JS-fatal capture path. Without a keep rule, R8 minification in a
// customer's release build can rename that field, silently breaking the reflection
// lookup with no JS_ERROR ever written - a release-only, 100%-reproducible failure
// mode (unlike a timing race) matching the reported incident.

describe("android/consumer-rules.pro", () => {
  const CONSUMER_RULES_PATH = path.join(__dirname, "../../android/consumer-rules.pro");
  const BUILD_GRADLE_PATH = path.join(__dirname, "../../android/build.gradle");

  it("keeps CatalystInstanceImpl.mJSExceptionHandler from R8 renaming", () => {
    const rules = fs.readFileSync(CONSUMER_RULES_PATH, "utf8");
    expect(rules).toMatch(
      /-keepclassmembers class com\.facebook\.react\.bridge\.CatalystInstanceImpl/,
    );
    expect(rules).toMatch(/mJSExceptionHandler/);
  });

  it("wires consumer-rules.pro into the library build via consumerProguardFiles", () => {
    const gradle = fs.readFileSync(BUILD_GRADLE_PATH, "utf8");
    expect(gradle).toMatch(/consumerProguardFiles\s+'consumer-rules\.pro'/);
  });
});

// ---------------------------------------------------------------------------
// Tests: normalizeStack - PII path stripping
// ---------------------------------------------------------------------------

describe("normalizeStack", () => {
  it("strips iOS dev path (address at + absolute path with spaces in dir name)", () => {
    const input =
      "at CrashComponent (address at /Users/jdoe/Library/Developer/CoreSimulator/Devices/DEV-UUID/data/Containers/Data/Application/APP-UUID/Library/Application Support/.expo-internal/725082b41d5a6cfa0709c88b3206c4cf.bundle:1:792150)";
    expect(normalizeStack(input)).toBe(
      "at CrashComponent (725082b41d5a6cfa0709c88b3206c4cf.bundle:1:792150)",
    );
  });

  it("strips iOS preview path (no address at, .jsbundle extension)", () => {
    const input =
      "at c (/Users/jdoe/Library/Developer/CoreSimulator/Devices/DEV-UUID/data/Containers/Data/Application/APP-UUID/Library/Application Support/.expo-internal/bundle-91d66976-9a30-47d9-b752-57c97ac593c7.jsbundle:633:288)";
    expect(normalizeStack(input)).toBe(
      "at c (bundle-91d66976-9a30-47d9-b752-57c97ac593c7.jsbundle:633:288)",
    );
  });

  it("strips Android path (address at + absolute path, no bundle extension)", () => {
    const input =
      "at CrashComponent (address at /data/user/0/com.sherlo.brain.tester/files/.expo-internal/253b9a00862a433a3d431bac5000eb82:1:794571)";
    expect(normalizeStack(input)).toBe(
      "at CrashComponent (253b9a00862a433a3d431bac5000eb82:1:794571)",
    );
  });

  it("leaves stack lines without filesystem paths unchanged", () => {
    const line = "at Object.foo (<anonymous>)";
    expect(normalizeStack(line)).toBe(line);
  });

  it("returns empty string unchanged", () => {
    expect(normalizeStack("")).toBe("");
  });
});
