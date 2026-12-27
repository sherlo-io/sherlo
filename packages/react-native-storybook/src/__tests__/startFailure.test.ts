// An app whose JavaScript dies as it starts, before Sherlo's Storybook ever drew:
// metro/polyfill.js is the earliest code in the bundle, so it is the one that says so over the
// app's line, as one `start-failed` message, dialing the bundler first.
import * as fs from "fs";
import * as path from "path";
import { describe, expect, it, vi } from "vitest";
import { BUNDLER_LINE_PATH } from "../constants";

const polyfillSource = fs.readFileSync(path.join(__dirname, "../../metro/polyfill.js"), "utf8");

type Mode = "default" | "storybook" | "testing";
type Factory = (...args: any[]) => unknown;

/**
 * A phone's JavaScript as the polyfill meets it: its native module, the bundle's url, Metro's __d.
 * `mode` is what native code reports (none: the probe finds no mode); `scriptURL` is where the
 * bundle came from, a bundler by default.
 */
function aStartingApp({
  mode,
  scriptURL = "http://10.0.2.2:8081/index.bundle?platform=android",
}: { mode?: Mode; scriptURL?: string } = {}) {
  const sherloModule = {
    sendMessage: vi.fn(),
    dialBundler: vi.fn(),
    ...(mode && { getSherloConstants: () => ({ mode }) }),
  };
  const sourceCode = { getConstants: () => ({ scriptURL }) };
  const modules: Record<string, unknown> = { SherloModule: sherloModule, SourceCode: sourceCode };
  let globalHandler: ((error: Error, isFatal: boolean) => void) | null = null;
  const defineCalls: unknown[][] = [];
  const metrosOwnDefine = (...args: unknown[]) => {
    defineCalls.push(args);
  };

  const fakeGlobal: Record<string, any> = {
    __turboModuleProxy: (name: string) => modules[name] ?? null,
    ErrorUtils: {
      getGlobalHandler: () => globalHandler,
      setGlobalHandler: (handler: (error: Error, isFatal: boolean) => void) => {
        globalHandler = handler;
      },
    },
    __d: metrosOwnDefine,
  };

  // The polyfill runs as Metro runs it: plain script source, with the app's global handed in.
  // eslint-disable-next-line no-new-func
  new Function("global", `"use strict";\n${polyfillSource}`)(fakeGlobal);

  return {
    fakeGlobal,
    metrosOwnDefine,
    /** Every call Metro's own __d received, the factory first. */
    defineCalls,
    sherloModule,
    /** Define the module's factory, as the bundle does. */
    define: (factory: Factory) => fakeGlobal.__d(factory),
    /** Run the module `__d` was handed at `index`, as Metro's require does. */
    requireModule: (index: number) =>
      (defineCalls[index][0] as Factory)(
        {},
        () => {},
        () => {},
        () => {},
        {},
        {},
        [],
      ),
    /** Let the polyfill's deferred ErrorUtils handler install, as it does once the bundle ran. */
    finishTheBundle: () => Promise.resolve().then(() => undefined),
    fatal: (error: Error, isFatal = true) => globalHandler!(error, isFatal),
    startFailedMessagesSent: () =>
      sherloModule.sendMessage.mock.calls
        .map(([json]) => JSON.parse(json))
        .filter((message) => message.action === "start-failed"),
  };
}

type App = ReturnType<typeof aStartingApp>;

const throwing = (error: Error) => () => {
  throw error;
};

describe("an app that dies as it starts", () => {
  it("a fatal error at start, before Storybook draws, is sent once as start-failed", async () => {
    const moments: Array<[string, Mode | undefined, (app: App) => Promise<void>, Error]> = [
      [
        "an entry module that throws",
        undefined,
        async (app) => {
          const error = new TypeError("undefined is not a function (near '...useStore...')");
          app.define(throwing(error));
          expect(() => app.requireModule(0)).toThrow(TypeError);
          await app.finishTheBundle();
          // The app's own fatal handler sees it too, after the polyfill chained over it.
          app.fatal(error);
        },
        new TypeError("undefined is not a function (near '...useStore...')"),
      ],
      [
        "a fatal error after the bundle ran but before anything drew",
        undefined,
        async (app) => {
          await app.finishTheBundle();
          app.fatal(new RangeError("Maximum call stack size exceeded"));
        },
        new RangeError("Maximum call stack size exceeded"),
      ],
      [
        // Storybook started by hand from the app's own root, three modules deep.
        "an app that draws Storybook from its own root, in the default mode",
        "default",
        async (app) => {
          app.define(throwing(new Error("the Storybook entry throws as it loads")));
          app.define(() => app.requireModule(0));
          app.define(() => app.requireModule(1));
          expect(() => app.requireModule(2)).toThrow("the Storybook entry throws");
          await app.finishTheBundle();
        },
        new Error("the Storybook entry throws as it loads"),
      ],
      [
        "an app opened on Storybook by hand, before any capture reloaded it",
        "storybook",
        async (app) => {
          app.define(throwing(new TypeError("Cannot read property of undefined")));
          expect(() => app.requireModule(0)).toThrow(TypeError);
          await app.finishTheBundle();
        },
        new TypeError("Cannot read property of undefined"),
      ],
    ];

    for (const [moment, mode, die, error] of moments) {
      const app = aStartingApp({ mode });
      await die(app);

      expect(app.startFailedMessagesSent(), moment).toEqual([
        { action: "start-failed", name: error.name, message: error.message },
      ]);
      // The line is dialed first, at the bundler the bundle came from.
      expect(app.sherloModule.dialBundler, moment).toHaveBeenCalledWith(
        `ws://10.0.2.2:8081${BUNDLER_LINE_PATH}`,
      );
      expect(app.sherloModule.dialBundler.mock.invocationCallOrder[0], moment).toBeLessThan(
        app.sherloModule.sendMessage.mock.invocationCallOrder[0],
      );
    }
  });

  it("a clean start, a caught require, a later error and a store build send nothing", async () => {
    const clean = aStartingApp();
    clean.define(() => ({ ok: true }));
    clean.requireModule(0);
    await clean.finishTheBundle();
    clean.fakeGlobal.__sherloStorybookRendered = true;
    // A fatal error once the Storybook drew is a story's, and a non-fatal one is no death at all.
    clean.fatal(new Error("a story threw"));
    clean.fatal(new Error("a warning"), false);
    expect(clean.startFailedMessagesSent()).toEqual([]);
    expect(clean.sherloModule.dialBundler).not.toHaveBeenCalled();

    // An optional require: the module throws and the app itself catches it.
    const caught = aStartingApp();
    caught.define(throwing(new Error("Cannot find module 'optional-peer'")));
    caught.define(() => {
      try {
        caught.requireModule(0);
      } catch {
        return { optionalPeer: null };
      }
      return { optionalPeer: true };
    });
    caught.requireModule(1);
    await caught.finishTheBundle();
    expect(caught.startFailedMessagesSent()).toEqual([]);

    // Outside testing mode, a module a screen requires later is the app's own business.
    const later = aStartingApp({ mode: "default" });
    later.define(() => ({ ok: true }));
    later.requireModule(0);
    await later.finishTheBundle();
    later.define(throwing(new Error("a screen of the app threw")));
    expect(() => later.requireModule(1)).toThrow("a screen of the app threw");
    expect(later.startFailedMessagesSent()).toEqual([]);

    // A store build's bundle comes from the device: it is left untouched.
    const store = aStartingApp({ mode: "default", scriptURL: "assets://index.android.bundle" });
    await store.finishTheBundle();
    expect(store.fakeGlobal.__d).toBe(store.metrosOwnDefine);
    expect(store.fakeGlobal.ErrorUtils.getGlobalHandler()).toBeNull();
    expect(store.sherloModule.sendMessage).not.toHaveBeenCalled();
  });

  it("the bundle's modules pass through, and a line that cannot send leaves the app's handler", async () => {
    for (const mode of ["testing", "default"] as const) {
      const app = aStartingApp({ mode });
      const factory = () => ({ ok: true });
      const factorySaw = vi.fn();
      const noop = () => {};
      const factoryArguments = [{}, noop, noop, noop, { exports: {} }, {}, [7], "extra"];

      app.fakeGlobal.__d(factory, 42, [7], "src/App.tsx", "a fifth argument");
      app.fakeGlobal.__d(factorySaw, 43, [], "src/Other.tsx");

      const [wrappedFactory, ...rest] = app.defineCalls[0];
      expect(wrappedFactory, mode).not.toBe(factory);
      expect(rest, mode).toEqual([42, [7], "src/App.tsx", "a fifth argument"]);
      (app.defineCalls[1][0] as Factory)(...factoryArguments);
      expect(factorySaw, mode).toHaveBeenCalledWith(...factoryArguments);
    }

    const app = aStartingApp();
    app.sherloModule.sendMessage.mockImplementation(() => {
      throw new Error("the native module is gone");
    });
    const appsOwnHandler = vi.fn();
    app.fakeGlobal.ErrorUtils.setGlobalHandler(appsOwnHandler);
    await app.finishTheBundle();

    const fatal = new Error("boom");
    expect(() => app.fatal(fatal)).not.toThrow();
    expect(appsOwnHandler).toHaveBeenCalledWith(fatal, true);
  });
});
