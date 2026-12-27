/**
 * Setup makes Storybook's start file open the app outside Storybook mode. The SDK's own reader
 * judges the rewritten file, so it is checked by the rules the launch entry uses.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import { writeStartFile } from "..";

const {
  detectStorybookSetup,
} = require("../../../../../../react-native-storybook/metro/detectStorybookSetup");

const DEFAULT_SETUP_START_FILE = [
  "import { registerRootComponent } from 'expo';",
  "import { view } from './storybook.requires';",
  "",
  "const StorybookUIRoot = view.getStorybookUI({});",
  "",
  "registerRootComponent(StorybookUIRoot);",
  "",
].join("\n");

const START_FILE = ".rnstorybook/index.tsx";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

let projectRoot: string;

/** An app holding these files and no other entry file. */
function app(files: Record<string, string | object>): string {
  projectRoot = world.project({ "package.json": { name: "acme-app" }, ...files });
  if (!("index.js" in files)) fs.rmSync(path.join(projectRoot, "index.js"));
  return projectRoot;
}

function read(file: string): string {
  return fs.readFileSync(path.join(projectRoot, file), "utf8");
}

describe("setup writes the Storybook start file", () => {
  it("puts the registration under isStorybookMode once, and loads the app otherwise", () => {
    const root = app({ "index.ts": "", [START_FILE]: DEFAULT_SETUP_START_FILE });

    expect(writeStartFile(root, ".rnstorybook")).toEqual({
      written: path.join(root, START_FILE),
    });

    const written = read(START_FILE);
    expect(written).toBe(
      [
        "import { isStorybookMode } from '@sherlo/react-native-storybook';",
        "import { registerRootComponent } from 'expo';",
        "import { view } from './storybook.requires';",
        "",
        "const StorybookUIRoot = view.getStorybookUI({});",
        "",
        "// Storybook in Storybook mode; the app otherwise, as a scene launch needs it.",
        "if (isStorybookMode) {",
        "  registerRootComponent(StorybookUIRoot);",
        "} else {",
        "  require('../index');",
        "}",
        "",
      ].join("\n"),
    );
    // Still Storybook's default setup to the SDK, so its launch entry keeps loading this file.
    expect(detectStorybookSetup(written)).toBe("default");

    expect(writeStartFile(root, ".rnstorybook")).toEqual({
      already: path.join(root, START_FILE),
    });
    expect(read(START_FILE)).toBe(written);
  });

  it("leaves a start file that already branches on Storybook mode as the person wrote it", () => {
    const branching = [
      "import { isStorybookMode } from '@sherlo/react-native-storybook';",
      "if (isStorybookMode) {",
      "  registerRootComponent(view.getStorybookUI({}));",
      "} else {",
      "  require('../index');",
      "}",
      "",
    ].join("\n");
    const root = app({ "index.ts": "", [START_FILE]: branching });

    expect(writeStartFile(root, ".rnstorybook")).toEqual({
      already: path.join(root, START_FILE),
    });
    expect(read(START_FILE)).toBe(branching);
  });

  it("leaves a start file that registers nothing yet, and names the app entry to load", () => {
    const oldSetup =
      "import { view } from './storybook.requires';\n\nexport default view.getStorybookUI({});\n";
    const root = app({ "index.ts": "", [START_FILE]: oldSetup });

    expect(writeStartFile(root, ".rnstorybook")).toEqual({
      unregistered: path.join(root, START_FILE),
      appRequest: "../index",
    });
    expect(read(START_FILE)).toBe(oldSetup);
  });

  it("leaves a start file that registers a root twice", () => {
    const twice = `${DEFAULT_SETUP_START_FILE}registerRootComponent(StorybookUIRoot);\n`;
    const root = app({ "index.ts": "", [START_FILE]: twice });

    expect(writeStartFile(root, ".rnstorybook")).toEqual({ left: "not-one-registration" });
    expect(read(START_FILE)).toBe(twice);
  });

  it("makes no start file where the Storybook folder has none, and names the file to create", () => {
    const root = app({ "index.ts": "", ".rnstorybook/main.ts": "" });

    expect(writeStartFile(root, ".rnstorybook")).toEqual({
      missing: path.join(root, ".rnstorybook/index.ts"),
      appRequest: "../index",
    });
    expect(fs.readdirSync(path.join(root, ".rnstorybook"))).toEqual(["main.ts"]);
  });

  it("rewrites the start file in a Storybook folder of another name", () => {
    const root = app({ "index.ts": "", "storybook/index.tsx": DEFAULT_SETUP_START_FILE });

    expect(writeStartFile(root, "storybook")).toEqual({
      written: path.join(root, "storybook/index.tsx"),
    });
  });

  it.each([
    ["the root index file when package.json names no main", undefined, "index.ts", "../index"],
    ["the file package.json names as main", "src/main.js", "src/main.js", "../src/main"],
    ["a .mjs main with its extension", "src/main.mjs", "src/main.mjs", "../src/main.mjs"],
    ["a package's entry by its name", "expo-router/entry", "app/home.tsx", "expo-router/entry"],
  ])("loads %s outside Storybook mode", (_case, main, appFile, request) => {
    const root = app({
      "package.json": { name: "acme-app", main },
      [appFile]: "",
      [START_FILE]: DEFAULT_SETUP_START_FILE,
    });

    writeStartFile(root, ".rnstorybook");

    expect(read(START_FILE)).toContain(`  require('${request}');`);
  });

  it("leaves the start file of an app with no entry file, printing nothing", async () => {
    const root = app({ [START_FILE]: DEFAULT_SETUP_START_FILE });

    const result = await world.run(async () => writeStartFile(root, ".rnstorybook"));

    expect(result.value).toEqual({ left: "no-app-entry" });
    expect(result.output).toBe("");
    expect(read(START_FILE)).toBe(DEFAULT_SETUP_START_FILE);
  });
});
