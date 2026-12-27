/**
 * THE METRO STEP OF `sherlo init`: what it does to `metro.config.js`, a file the customer wrote.
 *
 * The code runs for real against the faked outside world (`src/__tests__/outsideWorld`), on real
 * files in a folder of their own.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../../__tests__/outsideWorld";
import { metroConfig } from "..";

const SHERLO = "@sherlo/react-native-storybook/withStorybook";
const STORYBOOK_9 = "@storybook/react-native/metro/withStorybook";
const STORYBOOK_10 = "@storybook/react-native/withStorybook";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

/** A config that already loads Storybook's withStorybook, from the path given. */
function storybookConfig(from: string): string {
  return [
    "const { getDefaultConfig } = require('expo/metro-config');",
    `const withStorybook = require('${from}');`,
    "",
    "const config = getDefaultConfig(__dirname);",
    "",
    "module.exports = withStorybook(config);",
    "",
  ].join("\n");
}

const WITH_OTHER_PLUGIN = [
  "const { withNativeWind } = require('nativewind/metro');",
  `const withStorybook = require('${STORYBOOK_9}');`,
  "",
  "module.exports = withNativeWind(",
  "  withStorybook(config, {",
  "    /* TODO: fix enabled ); */",
  "    enabled: true,",
  "  }),",
  "  { input: './global.css' }",
  ");",
].join("\n");

it.each([
  ["Storybook 9", storybookConfig(STORYBOOK_9)],
  ["Storybook 10", storybookConfig(STORYBOOK_10)],
  ["no final newline", storybookConfig(STORYBOOK_9).trimEnd()],
  ["Windows line endings", storybookConfig(STORYBOOK_9).replace(/\n/g, "\r\n")],
  ["double quotes", storybookConfig(STORYBOOK_9).replace(/'/g, '"')],
  [
    "a member require",
    `const withStorybook = module.require('${STORYBOOK_9}');\n\nmodule.exports = withStorybook(config);\n`,
  ],
  ["another plugin around it", WITH_OTHER_PLUGIN],
])("only Storybook's path changes: %s", async (_config, before) => {
  const run = await setUpMetro(before);

  expect(run.error).toBeUndefined();
  expect(written()).toBe(before.replace(STORYBOOK_9, SHERLO).replace(STORYBOOK_10, SHERLO));
  expect(run.output).toContain("metro.config.js");
});

it("an aliased require keeps the developer's own name", async () => {
  await setUpMetro(
    `const { withStorybook: sb } = require('${STORYBOOK_9}');\n\nmodule.exports = sb(config);\n`,
  );

  expect(written()).toContain(`const sb = require('${SHERLO}')`);
  expect(written()).toContain("module.exports = sb(config);");
});

it("a second require of Storybook does not survive the rewrite", async () => {
  await setUpMetro(
    [
      `const withStorybook = require('${STORYBOOK_9}');`,
      `const again = require('${STORYBOOK_10}');`,
      "module.exports = withStorybook(config);",
      "",
    ].join("\n"),
  );

  expect(written()).toContain(SHERLO);
  expect(written()).not.toContain("@storybook/react-native");
});

it.each([
  [
    "module.exports",
    "const x = require('./x');\nmodule.exports = x.y(config);\n",
    "require('./x')",
    "module.exports = withStorybook(x.y(config))",
    /const withStorybook = require\(\s*'@sherlo\/react-native-storybook\/withStorybook'\s*\)/,
  ],
  [
    "export default",
    "import { getDefaultConfig } from 'expo/metro-config';\nconst config = getDefaultConfig(__dirname);\nexport default config;\n",
    "from 'expo/metro-config'",
    "export default withStorybook(config)",
    /import withStorybook from '@sherlo\/react-native-storybook\/withStorybook'/,
  ],
])(
  "a config with no withStorybook is wrapped, under the file's own imports: %s",
  async (_form, before, ownImport, wrapped, added) => {
    await setUpMetro(before);

    expect(written()).toContain(wrapped);
    expect(written().search(added)).toBeGreaterThan(written().indexOf(ownImport));
    expect(written().endsWith("\n")).toBe(true);

    // A second run finds it wired and adds nothing.
    const once = written();
    const again = await metroStep();
    expect(written()).toBe(once);
    expect(again.output).toContain("(already done)");
  },
);

it("a comment naming Sherlo is not a wiring", async () => {
  await setUpMetro(`// TODO: use ${SHERLO}\nmodule.exports = config;\n`);

  expect(written()).toContain("withStorybook(config)");
});

it.each([
  ["the short path", storybookConfig(SHERLO)],
  ["the older path", storybookConfig("@sherlo/react-native-storybook/metro/withStorybook")],
  [
    "an import",
    `import withStorybook from '${SHERLO}';\n\nexport default withStorybook(config, {});\n`,
  ],
  [
    "the older factory",
    [
      `const withStorybook = require('${STORYBOOK_9}');`,
      "const { createSherloStorybook } = require('@sherlo/react-native-storybook/metro');",
      "module.exports = createSherloStorybook(withStorybook)(config);",
      "",
    ].join("\n"),
  ],
])("a config that needs nothing is left as written: %s", async (_wiring, before) => {
  const run = await setUpMetro(before);

  expect(run.error).toBeUndefined();
  expect(written()).toBe(before);
  expect(run.output).toContain("(already done)");
});

it.each([
  [
    "the developer's own withStorybook",
    "const withStorybook = require('./tools/withStorybook');\nmodule.exports = withStorybook(config);\n",
  ],
  ["a path that only looks like Storybook", storybookConfig(`${STORYBOOK_10}-extras`)],
  ["a package that ends in Storybook's path", storybookConfig(`my-${STORYBOOK_9}`)],
  ["a function export", "module.exports = async () => ({ resolver: {} });\n"],
  ["no export", "const x = 1;\n"],
  ["code that does not parse", "module.exports = {"],
])("a config setup cannot edit is refused and left as written: %s", async (_shape, before) => {
  const run = await setUpMetro(before);

  expect(run.error!.message).toContain("Setup can't edit metro.config.js");
  expect(written()).toBe(before);
});

it.each([
  ["the returned name", "return config;", "return withStorybook(config);"],
  [
    "not the name a nested function returns",
    "const pick = () => { return other; };\n  return config;",
    "return withStorybook(config);",
  ],
  ["no name when two returns", "if (a) return a;\n  return b;", "module.exports = withStorybook("],
])("a function config's refusal shows the line to write: %s", async (_case, body, line) => {
  const run = await setUpMetro(`module.exports = () => {\n  ${body}\n};\n`);

  expect(run.error!.message).toContain(line);
  expect(run.error!.message).not.toContain("withStorybook(other)");
});

it.each([
  ["require", "module.exports = () => config;\n", ["require("], ["import withStorybook"]],
  ["import", "export default () => config;\n", ["import withStorybook"], ["require("]],
  ["unclear", "getDefaultConfig(__dirname);\n", ["require(", "import withStorybook"], []],
])("the refusal shows the lines the file can take: %s", async (_style, before, shown, hidden) => {
  const run = await setUpMetro(before);

  for (const words of shown) expect(run.error!.message).toContain(words);
  for (const words of hidden) expect(run.error!.message).not.toContain(words);
});

it("the refusal says to swap Storybook's own withStorybook", async () => {
  const run = await setUpMetro(
    `const withStorybook = require('${STORYBOOK_9}');\nmodule.exports = {`,
  );

  expect(run.error!.message).toContain("swap it for Sherlo's");
});

it.each([
  ["a bare app", {}, "require('@react-native/metro-config')"],
  ["an Expo app", { expo: "~54.0.0" }, "require('expo/metro-config')"],
])("a project with no Metro config gets one: %s", async (_app, dependencies, defaults) => {
  world.project({
    "package.json": { dependencies },
    "node_modules/expo/package.json": { name: "expo", version: "54.0.0" },
  });

  const run = await metroStep();

  expect(run.output).toContain("metro.config.js");
  expect(written()).toContain(defaults);
  expect(written()).toContain(`require('${SHERLO}')`);
  expect(written()).toContain("module.exports = withStorybook(config);");
});

it("the config file is the one package.json names", async () => {
  world.project({
    "package.json": { metro: {} },
    "metro.config.js.bak": storybookConfig(STORYBOOK_9),
  });

  const run = await metroStep();

  // The package.json is the config Metro loads, so setup writes no second one.
  expect(run.error!.message).toContain("Setup can't edit package.json");
  expect(fs.existsSync("metro.config.js")).toBe(false);
});

it.each([
  ["names no metro config", '{ "name": "app" }'],
  ["is not JSON", '{ "metro": '],
  ["holds null", "null"],
])("a package.json that %s is passed over for the config above", async (_why, packageJson) => {
  const root = world.project({
    "app/package.json": packageJson,
    "metro.config.js": storybookConfig(STORYBOOK_9),
  });
  process.chdir(path.join(root, "app"));

  await metroStep();

  expect(fs.readFileSync("../metro.config.js", "utf8")).toBe(storybookConfig(SHERLO));
  expect(fs.existsSync("metro.config.js")).toBe(false);
});

function metroStep() {
  return world.run(() => metroConfig(null));
}

async function setUpMetro(content: string) {
  world.project({ "metro.config.js": content });
  return metroStep();
}

function written(): string {
  return fs.readFileSync("metro.config.js", "utf8");
}
