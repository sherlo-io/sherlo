/**
 * WHAT `sherlo init` CHECKS ABOUT A PROJECT before it changes anything: where it was run, what is
 * installed and declared, the Metro config, and the commands a Storybook upgrade takes.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`), on real
 * files in a folder of their own; `pnpm` stands for the package manager's own version question.
 */
import path from "path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import type { ProjectFiles } from "../../../../__tests__/outsideWorld/project";
import {
  getDeclaredPackageVersion,
  refuseUnreadableMetroConfig,
  storybookUpgrade,
  validateProjectContext,
} from "..";

const REACT_NATIVE = { dependencies: { "react-native": "0.81.0" } };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

it.each<[string, ProjectFiles, string[]]>([
  ["an app", { "package.json": REACT_NATIVE }, []],
  [
    "a workspace root that is itself the app",
    { "package.json": { workspaces: ["packages/*"], ...REACT_NATIVE } },
    [],
  ],
  ["a folder with no package.json", { "docs/readme.md": "" }, ["No package.json in"]],
  [
    "a monorepo root, naming the app and no other workspace",
    {
      "package.json": { workspaces: ["apps/*"] },
      "apps/mobile/package.json": REACT_NATIVE,
      "apps/web/package.json": { dependencies: { react: "19.0.0" } },
    },
    ["This folder is a monorepo root", "apps/mobile"],
  ],
  [
    "a pnpm monorepo root",
    {
      "package.json": {},
      "pnpm-workspace.yaml": "packages:\n  - 'apps/*'\n",
      "apps/mobile/package.json": REACT_NATIVE,
    },
    ["This folder is a monorepo root", "apps/mobile"],
  ],
  [
    "a file among the workspaces",
    {
      "package.json": { workspaces: { packages: ["apps/*"] } },
      "apps/notes.md": "not a folder",
      "apps/mobile/package.json": REACT_NATIVE,
    },
    ["This folder is a monorepo root", "apps/mobile"],
  ],
  [
    "a pnpm-workspace.yaml that is a folder",
    { "package.json": {}, "pnpm-workspace.yaml/keep": "" },
    ["pnpm-workspace.yaml is a folder: remove it"],
  ],
])("where setup runs: %s", async (_case, files, refusal) => {
  const root = world.project(files);
  if (!("package.json" in files)) process.chdir(path.join(root, "docs"));

  const run = await world.run(() => validateProjectContext());

  if (refusal.length === 0) expect(run.error).toBeUndefined();
  for (const words of refusal) expect(run.error!.message).toContain(words);
  expect(run.error?.message ?? "").not.toContain("apps/web");
});

it.each([
  ["no Metro config", null],
  ["a config with no withStorybook", "module.exports = getDefaultConfig(__dirname);\n"],
  [
    "Storybook's withStorybook",
    "const withStorybook = require('@storybook/react-native/metro/withStorybook');\nmodule.exports = withStorybook(config);\n",
  ],
  [
    "a config already wired for Sherlo",
    "const withStorybook = require('@sherlo/react-native-storybook/withStorybook');\nmodule.exports = withStorybook(config);\n",
  ],
])("the check lets the Metro step handle %s", async (_case, content) => {
  world.project(content === null ? {} : { "metro.config.js": content });

  const run = await world.run(() => refuseUnreadableMetroConfig());

  expect(run.error).toBeUndefined();
});

it.each([
  [
    "a function export",
    "module.exports = async () => ({ resolver: {} });\n",
    "module.exports = withStorybook(config)",
    "import withStorybook",
  ],
  [
    "a broken file",
    "const x = require('./x');\nmodule.exports = {",
    "module.exports = withStorybook(config)",
    "import withStorybook",
  ],
  [
    "an ES module one, in its own import form",
    "import { getDefaultConfig } from 'expo/metro-config';\nexport default () => getDefaultConfig(__dirname);\n",
    "import withStorybook from",
    "require(",
  ],
])(
  "a Metro config setup cannot edit is refused before anything changes: %s",
  async (_case, content, shown, hidden) => {
    world.project({ "metro.config.js": content });

    const run = await world.run(() => refuseUnreadableMetroConfig());

    expect(run.error!.message).toContain("Setup can't edit metro.config.js");
    expect(run.error!.message).toContain(shown);
    expect(run.error!.message).not.toContain(hidden);
  },
);

it("Storybook packages with no version 10 are removed and the others upgraded, each once", async () => {
  world.project({
    "package.json": {
      dependencies: {
        storybook: "8.6.4",
        "@storybook/react-native": "8.6.4",
        "@storybook/addon-essentials": "8.6.4",
        "@storybook/addon-react-native-web": "0.0.29",
        "storybook-addon-theirs": "1.0.0",
        react: "19.0.0",
      },
    },
    "package-lock.json": "{}",
  });

  const run = await world.run(() => storybookUpgrade());

  expect(run.value!.commands).toEqual([
    expect.stringMatching(/uninstall @storybook\/addon-essentials storybook$/),
    "npm i @storybook/react-native@^10 storybook@^10",
  ]);
});

it("with nothing to remove the upgrade is one command, adding storybook too", async () => {
  world.project({
    "package.json": { dependencies: { "@storybook/react-native": "9.0.0" } },
    "package-lock.json": "{}",
  });

  const run = await world.run(() => storybookUpgrade());

  expect(run.value!.commands).toEqual([
    expect.stringMatching(/@storybook\/react-native@\^10 storybook@\^10$/),
  ]);
});

it.each([
  ["10.4.0", true],
  ["10.10.2", true],
  ["11.0.0", true],
  ["10.4.0-rc.1", true],
  ["10.3.9", false],
  ["9.15.0", false],
  ["latest", false],
])("pnpm %s lets the upgrade run esbuild: %s", async (version, allows) => {
  world.project({
    "package.json": { dependencies: { "@storybook/react-native": "9.0.0" } },
    "pnpm-lock.yaml": "",
  });
  world.programs.on("pnpm", { stdout: `${version}\n` });

  const run = await world.run(() => storybookUpgrade());

  expect(run.value!.commands[0].endsWith(" --allow-build=esbuild")).toBe(allows);
});

it.each<[string, ProjectFiles, string | null]>([
  [
    "installed under an alias, in a folder above the app",
    {
      "app/package.json": { dependencies: { "react-native": "npm:react-native-tvos@0.81.0-0" } },
      "node_modules/react-native/package.json": {
        name: "react-native-tvos",
        version: "0.81.0-0",
      },
    },
    "0.81.0-0",
  ],
  [
    "declared by the monorepo root",
    {
      "package.json": { workspaces: ["app"], devDependencies: { "react-native": "0.81.0" } },
      "app/package.json": {},
      "node_modules/react-native/package.json": { version: "0.81.0" },
    },
    "0.81.0",
  ],
  [
    "hoisted there for a sibling app only",
    {
      "package.json": { workspaces: ["app"] },
      "app/package.json": {},
      "node_modules/react-native/package.json": { version: "0.81.0" },
    },
    null,
  ],
])("a package is the app’s when the app or the root declares it: %s", async (_case, files, is) => {
  const root = world.project(files);
  process.chdir(path.join(root, "app"));

  const run = await world.run(() => getDeclaredPackageVersion("react-native"));

  expect(run.value).toBe(is);
});
