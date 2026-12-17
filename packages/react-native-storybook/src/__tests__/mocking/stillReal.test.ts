/**
 * What a captured story ran as real code: the recording stand-in the polyfill puts on every app
 * module the bundler listed, installed only when the JavaScript starts in a capture's testing
 * mode, and what the SDK reads of it for the story on screen.
 */
import * as fs from "fs";
import * as path from "path";

const { mockGetMode } = vi.hoisted(() => ({ mockGetMode: vi.fn() }));

vi.mock("../../SherloModule", () => ({
  default: { getMode: mockGetMode },
}));

import { activateMocksForStory } from "../../getStorybook/storyMockActivation";
import { activateMocks, clearMocks } from "../../mocking/registry";
import {
  startStillRealStory,
  stillRealModulesOfStory,
  stillRealModulesWithExports,
} from "../../mocking/stillReal";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const stillRealBundler = require("../../../metro/stillReal.js");

const polyfillSource = fs.readFileSync(path.join(__dirname, "../../../metro/polyfill.js"), "utf8");

type Watcher = {
  isTesting: boolean;
  startStory: () => void;
  readStory: () => { module: string; exports: string[] }[];
};

// The polyfill run as the app's JavaScript starts in `mode`, with the bundler's list of modules.
function startAppIn(mode: string, paths: Record<string, string>) {
  const original = vi.fn();
  const fakeGlobal: Record<string, any> = {
    __turboModuleProxy: (name: string) =>
      name === "SherloModule" ? { getSherloConstants: () => ({ mode, recorder: true }) } : null,
    __d: original,
    __sherloStillRealPaths: paths,
  };
  // eslint-disable-next-line no-new-func
  new Function("global", `"use strict";\n${polyfillSource}`)(fakeGlobal);
  return { fakeGlobal, original };
}

// Define and evaluate module `id`, whose factory leaves `exportsObject`, and give back its exports
// as the app's other modules would get them.
function evaluateModule(app: ReturnType<typeof startAppIn>, id: number, exportsObject: any): any {
  if (app.fakeGlobal.__d === app.original) return { exports: exportsObject };
  app.fakeGlobal.__d(
    (_g: unknown, _r: unknown, _i: unknown, _a: unknown, mod: any) => {
      mod.exports = exportsObject;
    },
    id,
    [],
  );
  const wrapped = app.original.mock.calls[app.original.mock.calls.length - 1][0];
  const module: any = { exports: {} };
  wrapped.call(undefined, app.fakeGlobal, null, null, null, module, module.exports, []);
  return module;
}

function installWatcherOf(app: ReturnType<typeof startAppIn>): Watcher {
  (globalThis as { __sherloStillReal?: Watcher }).__sherloStillReal =
    app.fakeGlobal.__sherloStillReal;
  return app.fakeGlobal.__sherloStillReal;
}

beforeEach(() => {
  mockGetMode.mockReturnValue("testing");
});

afterEach(() => {
  delete (globalThis as { __sherloStillReal?: Watcher }).__sherloStillReal;
  clearMocks();
  vi.clearAllMocks();
});

describe("what a captured story ran as real code", () => {
  it("a story lists exactly the app modules its screen called, each once, with the exports it read", () => {
    const app = startAppIn("testing", {
      "7": "src/chat/client.ts",
      "8": "src/profile.ts",
      "9": "src/unused.ts",
    });
    const client = evaluateModule(app, 7, { sendMessage: () => 1, other: () => 2 });
    const profile = evaluateModule(app, 8, { name: "Ada" });
    evaluateModule(app, 9, { never: 1 });
    installWatcherOf(app);

    startStillRealStory();
    client.exports.sendMessage();
    client.exports.sendMessage();
    client.exports.other();
    expect(profile.exports.name).toBe("Ada");

    expect(stillRealModulesWithExports()).toEqual([
      { module: "src/chat/client.ts", exports: ["other", "sendMessage"] },
      { module: "src/profile.ts", exports: ["name"] },
    ]);
    expect(stillRealModulesOfStory()).toEqual(["src/chat/client.ts", "src/profile.ts"]);
  });

  it("the next story starts with nothing read, and an export is the very value the module made", () => {
    const real = { sendMessage: () => 1 };
    const app = startAppIn("testing", { "7": "src/chat.ts" });
    const chat = evaluateModule(app, 7, real);
    installWatcherOf(app);

    expect(chat.exports.sendMessage).toBe(real.sendMessage);
    startStillRealStory();

    expect(stillRealModulesOfStory()).toEqual([]);
  });

  it("activating the same story again starts its list empty, as it does its unanswered requests", () => {
    const app = startAppIn("testing", { "7": "src/chat.ts" });
    const chat = evaluateModule(app, 7, { sendMessage: () => 1 });
    installWatcherOf(app);

    activateMocksForStory("chat--default");
    expect(chat.exports.sendMessage).toBeDefined();
    expect(stillRealModulesOfStory()).toEqual(["src/chat.ts"]);

    activateMocksForStory("chat--default");
    expect(stillRealModulesOfStory()).toEqual([]);
  });

  it("a module the story mocks is never listed as real", () => {
    const app = startAppIn("testing", { "7": "src/chat/client.ts", "8": "src/profile.ts" });
    const client = evaluateModule(app, 7, { sendMessage: () => 1 });
    const profile = evaluateModule(app, 8, { name: "Ada" });
    installWatcherOf(app);
    activateMocks({ "./src/chat/client": { sendMessage: () => 2 } } as any);

    startStillRealStory();
    client.exports.sendMessage();
    profile.exports.name;

    expect(stillRealModulesOfStory()).toEqual(["src/profile.ts"]);
  });

  it("an app not launched for a capture installs no watching and lists nothing", () => {
    for (const mode of ["storybook", "default"]) {
      const app = startAppIn(mode, { "7": "src/chat.ts" });
      expect(app.fakeGlobal.__sherloStillReal).toBeUndefined();
    }

    startStillRealStory();
    expect(stillRealModulesOfStory()).toEqual([]);
  });

  it("in a cloud test run no module's exports are wrapped", () => {
    // A cloud test run's bundle is built for the device, never served by a bundler. Build it the
    // way the bundler would, and start the app in the testing mode a cloud test run reports.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const applySherloTransforms = require("../../../metro/applySherloTransforms");
    const tmpDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "sherlo-cloud-run-"));
    const scriptsBeforeTheModules: any[] = [];
    try {
      const config = applySherloTransforms(
        {
          projectRoot: tmpDir,
          resolver: {},
          serializer: {
            customSerializer: (_entry: string, preModules: any[]) => {
              scriptsBeforeTheModules.push(...preModules);
              return "bundle";
            },
          },
        },
        { enabled: true },
      );
      const graph = { dependencies: new Map([[path.join(tmpDir, "src/chat.ts"), {}]]) };
      config.serializer.customSerializer("index.js", [], graph, {
        createModuleId: () => 7,
        projectRoot: tmpDir,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    const bundleGlobals: Record<string, any> = {};
    for (const script of scriptsBeforeTheModules) {
      // eslint-disable-next-line no-new-func
      new Function("globalThis", script.output[0].data.code)(bundleGlobals);
    }

    const app = startAppIn("testing", bundleGlobals.__sherloStillRealPaths);
    const chat = { sendMessage: () => "sent" };

    expect(evaluateModule(app, 7, chat).exports).toBe(chat);
    installWatcherOf(app);
    startStillRealStory();
    chat.sendMessage();
    expect(stillRealModulesWithExports()).toEqual([]);
  });

  it("leaves a module the bundler did not list as it was, and keeps a called export callable", () => {
    const real = { a: 1 };
    const app = startAppIn("testing", { "99": "src/other.ts", "7": "src/fn.ts" });
    expect(evaluateModule(app, 5, real).exports).toBe(real);

    const fn = evaluateModule(
      app,
      7,
      Object.assign(() => "called", { extra: 1 }),
    );
    installWatcherOf(app);
    startStillRealStory();
    expect(fn.exports()).toBe("called");
    expect(stillRealModulesWithExports()).toEqual([{ module: "src/fn.ts", exports: ["(call)"] }]);
  });

  it("the list is read once per capture, not once per settle check", () => {
    const readStory = vi.fn(() => [{ module: "src/chat.ts", exports: ["sendMessage"] }]);
    (globalThis as { __sherloStillReal?: Watcher }).__sherloStillReal = {
      isTesting: true,
      startStory: vi.fn(),
      readStory,
    };

    // Everything the story's lifecycle does - start it, activate its mocks - reads nothing.
    startStillRealStory();
    expect(readStory).not.toHaveBeenCalled();

    // The capture reads the record: one read.
    expect(stillRealModulesOfStory()).toEqual(["src/chat.ts"]);
    expect(readStory).toHaveBeenCalledTimes(1);
  });
});

describe("the bundler list", () => {
  const create = (() => {
    let next = 0;
    const ids = new Map<string, number>();
    return (p: string) => ids.get(p) ?? (ids.set(p, (next += 1)), next);
  })();

  it("lists the project's own modules, from the root with no leading './', and no others", () => {
    const graph = new Map(
      [
        "/app/src/chat/client.ts",
        "/app/node_modules/react/index.js",
        "/app/node_modules/@sherlo/react-native-storybook/dist/x.js",
        "/app/src/Chat.stories.tsx",
        "/app/.rnstorybook/storybook.requires.ts",
        "/app/.sherlo/mocks/a.js",
        "/other/outside.ts",
        "/app/src/logo.png",
      ].map((p) => [p, {}]),
    );

    const paths = stillRealBundler.appModulePathsOf(graph, create, "/app");

    expect(Object.values(paths)).toEqual(["src/chat/client.ts"]);
  });

  it("adds one script before the modules, naming the list", () => {
    const delegate = vi.fn(() => "bundle");
    const graph = { dependencies: new Map([["/app/src/a.ts", {}]]) };
    const options = { createModuleId: create, projectRoot: "/app" };

    stillRealBundler.withStillRealList(delegate, "/app")("entry", [], graph, options);

    const modules = (delegate.mock.calls[0] as any[])[1];
    expect(modules).toHaveLength(1);
    expect(modules[0].output[0].data.code).toContain("__sherloStillRealPaths");
  });

  it("lists the libraries that hold a private copy of a package, scoped packages included", () => {
    const graph = new Map(
      [
        "/app/node_modules/amp-lib/index.js",
        "/app/node_modules/pkg/index.js",
        "/app/node_modules/amp-lib/node_modules/pkg/index.js",
        "/app/node_modules/other-lib/node_modules/pkg/dist/a.js",
        "/app/node_modules/amp-lib/node_modules/@scope/kit/index.js",
      ].map((p) => [p, {}]),
    );

    // Keyed by each declared mock key, a subpath's package found through its package name.
    const mockKeys = ["pkg/analytics", "@scope/kit/deep", "amp-lib", "unrelated"];

    expect(stillRealBundler.privateCopiesOf(graph, mockKeys)).toEqual({
      "pkg/analytics": ["amp-lib", "other-lib"],
      "@scope/kit/deep": ["amp-lib"],
    });
  });

  it("adds the private copies to the script only when there are some", () => {
    const delegate = vi.fn(() => "bundle");
    const options = { createModuleId: create, projectRoot: "/app" };
    const withCopy = { dependencies: new Map([["/app/node_modules/a/node_modules/b/i.js", {}]]) };
    const without = { dependencies: new Map([["/app/node_modules/b/i.js", {}]]) };

    const keys = ["b/sub"];
    stillRealBundler.withStillRealList(delegate, "/app", keys)("entry", [], withCopy, options);
    stillRealBundler.withStillRealList(delegate, "/app", keys)("entry", [], without, options);

    const code = (call: number) => (delegate.mock.calls[call] as any[])[1][0].output[0].data.code;
    expect(code(0)).toContain('__sherloPrivateCopies = {"b/sub":["a"]}');
    expect(code(1)).not.toContain("__sherloPrivateCopies");
  });

  it("a bundler config carries the list serializer unless Sherlo is disabled", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const applySherloTransforms = require("../../../metro/applySherloTransforms");
    const configFor = (enabled: boolean) => {
      const tmpDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "sherlo-still-real-"));
      try {
        return applySherloTransforms({ projectRoot: tmpDir, resolver: {} }, { enabled });
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    };

    expect(typeof configFor(true).serializer.customSerializer).toBe("function");
    expect(configFor(false).serializer.customSerializer).toBeUndefined();
  });
});
