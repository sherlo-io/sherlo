"use strict";

// ---------------------------------------------------------------------------
// Bundle lane (SHERLO-1734 Phase 2)
// ---------------------------------------------------------------------------
//
// JS-only lane (no device/emulator): it builds a tiny fixture app with REAL
// Metro programmatically and asserts on the bundle output:
//   - a story declares a mock  -> the mock shim is present (the mocked import was
//                                 redirected through createMockable).
//   - no story declares one    -> zero mocking artifacts, even though the layer is
//                                 installed for every project with no option named.
//
// This runs under `yarn test` alongside the unit tests, so a red bundle lane
// fails the PR.

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { fixtureMetroConfig } from "./fixtureMetroConfig";

const Metro = require("metro");
const applySherloTransforms = require("../../../metro/applySherloTransforms");

const MOCKS_DIR_FRAGMENT = path.join(".cache", "sherlo", "mocks");

// Builds the fixture project on disk and returns its root directory.
//
// `declaresMock` decides whether the story file declares a mock at all - the only
// difference between the two cases below, now that no option turns the layer on or off.
//
// Layout:
//   index.js                         entry - imports the mocked lib (CommonJS)
//   src/Widget.stories.js            declares parameters.sherlo.mocks (or nothing)
//   node_modules/mocked-lib          the module being mocked
//   node_modules/@sherlo/...         a minimal stand-in for the SDK package that
//                                    provides the `./mocking` export the shim needs
function createFixture(declaresMock: boolean): string {
  // realpath so projectRoot matches the path Metro's file watcher indexes
  // (macOS /var -> /private/var); otherwise Metro cannot SHA-1 the entry file.
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-bundle-fixture-")));

  const write = (rel: string, content: string) => {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  };

  // Entry: CommonJS so no ESM transform is required for the fixture itself.
  write("index.js", "const lib = require('mocked-lib');\nmodule.exports = lib.greeting();\n");

  // Story file: only ever read from disk by the config-time scan.
  write(
    "src/Widget.stories.js",
    declaresMock
      ? "import { mock } from '@sherlo/react-native-storybook';\n" +
          "export const Basic = { parameters: { sherlo: { mocks: [mock(() => import('mocked-lib'), { greeting: () => 'mocked' })] } } };\n"
      : "export const Basic = {};\n",
  );

  // The module being mocked - carries a distinctive marker so we can find it.
  write(
    "node_modules/mocked-lib/package.json",
    JSON.stringify({ name: "mocked-lib", version: "1.0.0", main: "index.js" }),
  );
  write(
    "node_modules/mocked-lib/index.js",
    "module.exports = { greeting: function () { return 'MOCKED_LIB_REAL_MODULE'; } };\n",
  );

  // Minimal stand-in for @sherlo/react-native-storybook providing createMockable
  // via the ./mocking export the shim requires. Both the exports map and a
  // physical subpath file are provided so it resolves whether or not Metro
  // enforces package exports.
  const sherloPkg = {
    name: "@sherlo/react-native-storybook",
    version: "1.0.0",
    main: "index.js",
    exports: {
      "./mocking": {
        "react-native": "./dist/mocking/index.js",
        require: "./dist/mocking/index.js",
        default: "./dist/mocking/index.js",
      },
    },
  };
  write("node_modules/@sherlo/react-native-storybook/package.json", JSON.stringify(sherloPkg));
  write("node_modules/@sherlo/react-native-storybook/index.js", "module.exports = {};\n");
  const createMockableStub =
    "exports.createMockable = function createMockable(key, real) { return real; };\n";
  write("node_modules/@sherlo/react-native-storybook/dist/mocking/index.js", createMockableStub);
  write("node_modules/@sherlo/react-native-storybook/mocking/index.js", createMockableStub);

  return root;
}

async function buildBundle(root: string): Promise<string> {
  const baseConfig = await fixtureMetroConfig(root);

  // applySherloTransforms is exactly what withStorybook() applies under the hood.
  const config = applySherloTransforms(baseConfig, {});

  const { code } = await Metro.runBuild(config, {
    entry: "index.js",
    platform: "ios",
    dev: false,
    minify: false,
  });
  return code;
}

describe("bundle lane - module mocking shims in real Metro output", () => {
  // Real Metro builds are slower than unit tests; give them room.
  const TIMEOUT = 120_000;

  it(
    "a declared mock -> the mocked import is redirected through a createMockable shim",
    async () => {
      const root = createFixture(true);
      try {
        const code = await buildBundle(root);

        // The shim's body (a createMockable call for the mocked key) is bundled.
        expect(code).toContain("createMockable");
        expect(code).toContain("mocked-lib");
        // The real module is still present (the shim requires it under the hood).
        expect(code).toContain("MOCKED_LIB_REAL_MODULE");

        // A shim file was physically emitted for the scanned key.
        const mocksDir = path.join(root, "node_modules", MOCKS_DIR_FRAGMENT);
        const shims = fs.readdirSync(mocksDir).filter((f) => f.startsWith("mock-"));
        expect(shims.length).toBe(1);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );

  it(
    "a bundled story's mock is handed the module its import names, as the story wrote it",
    async () => {
      const root = createFixture(true);
      try {
        // The app bundles the story file itself, written as CommonJS like the fixture's entry.
        fs.writeFileSync(path.join(root, "index.js"), "require('./src/Widget.stories');\n");
        fs.writeFileSync(
          path.join(root, "src/Widget.stories.js"),
          "const { mock } = require('@sherlo/react-native-storybook');\n" +
            "exports.Basic = { parameters: { sherlo: { mocks: [mock(() => import('mocked-lib'), { greeting: 'mocked' })] } } };\n",
        );

        const code = await buildBundle(root);

        expect(code).toMatch(/greeting: 'mocked'\s*\},\s*"mocked-lib"\)/);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );

  it(
    "a project with no mock declared -> the bundle contains zero mocking artifacts",
    async () => {
      const root = createFixture(false);
      try {
        const code = await buildBundle(root);

        // The real module is bundled directly, with no shim indirection.
        expect(code).toContain("MOCKED_LIB_REAL_MODULE");
        expect(code).not.toContain("createMockable");
        expect(code).not.toContain(MOCKS_DIR_FRAGMENT);

        // No shim directory was created at all.
        expect(fs.existsSync(path.join(root, "node_modules", MOCKS_DIR_FRAGMENT))).toBe(false);
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );
});
