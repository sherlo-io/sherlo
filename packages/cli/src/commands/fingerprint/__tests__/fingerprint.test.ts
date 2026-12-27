/**
 * `sherlo fingerprint` over a real project folder: what it prints, the file it writes and what it
 * says against an earlier one. It runs the real `@expo/fingerprint`; only child programs are faked.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import { writeFiles, type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import fingerprint from "..";

const SECRET = "sk-live-this-must-never-be-written";
const HEX = "[0-9a-f]{64}";
const SHORT = "[0-9a-f]{12}";

const appJson = (apiKey: string) => ({ expo: { name: "app", slug: "app", extra: { apiKey } } });

const yarnLock = (...packages: string[]) =>
  `# yarn lockfile v1\n\n${packages
    .map((each) => `${each}:\n  version "${each.split("@")[1]}"\n`)
    .join("\n")}`;

/** A project with its own native folders. The fake `expo` reads the app config that gets hashed. */
const APP: ProjectFiles = {
  "package.json": { name: "app", version: "1.0.0" },
  // Keeps the library from starting React Native's own autolinking, which no fixture installs.
  "fingerprint.config.js": "module.exports = { useRNCoreAutolinkingFromExpo: true };",
  "app.json": appJson(SECRET),
  "node_modules/expo/package.json": { name: "expo", version: "52.0.0" },
  "node_modules/expo/config.js": `const fs = require('fs');
const path = require('path');
exports.getConfig = (root) => ({
  exp: JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo,
});`,
  "node_modules/@expo/env/package.json": { name: "@expo/env", version: "1.0.0" },
  "node_modules/@expo/env/index.js": "exports.load = () => {};",
  "yarn.lock": yarnLock("left-pad@1.3.0", "loose@1.0.1", "loose@1.2.0", "react@18.2.0"),
  "android/app/build.gradle": "android { }\n",
  "ios/Podfile": "platform :ios\n",
  "ios/Podfile.lock": "PODS:\n  - React (0.80.0)\n",
  "src/App.tsx": "export const App = 1;",
  "src/Old.tsx": "export const Old = 1;",
  ".rnstorybook/main.ts": 'export default { stories: ["a"] };',
};

/** A project that names a package it has not installed, so its app build cannot be identified. */
const NOT_INSTALLED: ProjectFiles = {
  "package.json": { name: "app", dependencies: { "expo-crypto": "~1.0.0" } },
};

const GENERATED = "./.rnstorybook/storybook.requires.ts";

/** The module manifest a test run writes beside its bundle. */
const manifest = (...modules: string[]) => ({
  version: 1,
  header: {
    generatedFiles: {
      [GENERATED]: { generatedBy: "storybook-requires", inputs: ["./.rnstorybook/main.ts"] },
    },
  },
  moduleHashes: Object.fromEntries(modules.map((each) => [each, "hash"])),
  storyClosures: {},
});

const MODULES = ["src/App.tsx", "src/Old.tsx", "node_modules/react/index.js", GENERATED];

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  delete process.env.SHERLO_TOKEN;
  world.programs.on("npx", { argsInclude: "resolve", stdout: '{"modules":[]}' });
  autolinks("1.0.0");
});

afterEach(async () => {
  await world.close();
});

/** What React Native's autolinking answers: one native module, at this version. */
function autolinks(version: string): void {
  const root = path.join(world.root, "native-kit");
  writeFiles(root, { "package.json": { name: "native-kit", version } });
  world.programs.on("npx", {
    argsInclude: "react-native config",
    stdout: JSON.stringify({
      dependencies: {
        "native-kit": { name: "native-kit", root, platforms: { android: {}, ios: {} } },
      },
    }),
  });
}

function bundleFolder(files: ProjectFiles): string {
  const folder = path.join(world.root, "bundle");
  writeFiles(folder, files);
  return folder;
}

const run = (options: Parameters<typeof fingerprint>[0]) => world.run(() => fingerprint(options));

describe("sherlo fingerprint", () => {
  it("each layer prints one line with its full digest", async () => {
    const projectRoot = world.project(APP);

    const plain = await run({});

    expect(plain.exitCode).toBe(0);
    expect(plain.output.split("\n")).toEqual([
      expect.stringMatching(`^native {8}${HEX}$`),
      expect.stringMatching(`^dependencies {2}${HEX}$`),
      expect.stringMatching(/^js {12}not computed \(needs a module manifest; pass --bundle-dir /),
      expect.stringMatching(`^base android {2}${HEX}$`),
      expect.stringMatching(`^base ios {6}${HEX}$`),
      "",
    ]);

    const bundleDir = bundleFolder({ "module-manifest.android.json": manifest(...MODULES) });
    const verbose = await run({ projectRoot, bundleDir, verbose: true });
    const [android, ios] = verbose.output.split(/^base android|^base ios/m).slice(1);
    for (const line of [
      `^ {2}dir {6}android {2}${SHORT}$`,
      `^ {2}contents expoConfig {2}${SHORT}$`,
      "^ {2}source {3}yarn\\.lock$",
      "^ {2}package {2}loose@1\\.0\\.1, 1\\.2\\.0$",
      `^js android {4}${HEX}$`,
      `^ {2}file {5}src/App\\.tsx {2}${SHORT}$`,
    ]) {
      expect(verbose.output).toMatch(new RegExp(line, "m"));
    }
    expect(ios).toMatch(new RegExp(`^ {2}lockfile ios/Podfile\\.lock {2}${SHORT}$`, "m"));
    expect(ios).toContain("  workflow bare\n");
    expect(ios).toContain("  autolinked native-kit@1.0.0\n");
    expect(android).not.toContain("lockfile");
    expect(verbose.output).not.toContain(SECRET);

    world.project(NOT_INSTALLED);
    const unidentified = await run({});

    for (const layer of ["native       ", "base android ", "base ios     "]) {
      expect(unidentified.output).toContain(`${layer} not computed (package.json declares "expo-`);
    }
    expect(unidentified.output).toMatch(new RegExp(`^dependencies {2}${HEX}$`, "m"));
  });

  it("--layer prints one digest or refuses with the reason", async () => {
    const projectRoot = world.project(APP);
    const bundleDir = bundleFolder({ "module-manifest.android.json": manifest(...MODULES) });
    const report = await run({ projectRoot, bundleDir });
    const reported = Object.fromEntries(
      report.output.split("\n").map((each) => each.split(/ {2,}/)),
    );

    for (const layer of ["native", "dependencies", "base:android", "base:ios", "js:android"]) {
      const one = await run({ projectRoot, bundleDir, layer });

      expect(one.output, layer).toBe(`${reported[layer.replace(":", " ")]}\n`);
      expect(one.exitCode).toBe(0);
    }
    expect(reported["base android"]).not.toBe(reported["base ios"]);

    const refusals: [string, string | undefined, RegExp][] = [
      ["js:ios", bundleDir, /js ios layer could not be computed.*holds no ios module manifest/s],
      ["js:android", undefined, /js android layer could not be computed.*--bundle-dir/s],
      ["base", undefined, /Unknown layer "base".*base:android, base:ios, js:android, js:ios/s],
    ];
    for (const [layer, folder, reason] of refusals) {
      const refused = await run({ projectRoot, bundleDir: folder, layer });

      expect(refused.error?.message, layer).toMatch(reason);
      expect(refused.output, "nothing a script could take for a digest").toBe("");
    }

    const unidentified = world.project(NOT_INSTALLED);
    for (const layer of ["native", "base:ios"]) {
      const refused = await run({ projectRoot: unidentified, layer });

      expect(refused.error?.message).toContain(
        `The ${layer.replace(":", " ")} layer could not be computed: package.json declares`,
      );
      expect(refused.output).toBe("");
    }
  });

  it("--write gives the same bytes every time and no file contents", async () => {
    const projectRoot = world.project(APP);
    const bundleDir = bundleFolder({ "module-manifest.android.json": manifest("src/App.tsx") });

    const written = await run({ projectRoot, bundleDir, write: "first.json" });
    await run({ projectRoot, bundleDir, write: "second.json" });

    expect(written.output).toContain("\nWritten to first.json\n");
    const text = fs.readFileSync("first.json", "utf8");
    expect(fs.readFileSync("second.json", "utf8")).toBe(text);
    expect(text.endsWith("}\n")).toBe(true);
    expect(text).not.toContain(SECRET);

    const document = JSON.parse(text);
    expect(Object.keys(document)).toEqual([
      "formatVersion",
      "cliVersion",
      "native",
      "dependencies",
      "js",
      "base",
    ]);
    const digest = expect.stringMatching(HEX);
    expect(document).toMatchObject({ formatVersion: 3, cliVersion: expect.any(String) });
    for (const source of document.native.sources) {
      expect(Object.keys(source)).toEqual(["type", "id", "hash"]);
    }
    expect(document.native.sources).toContainEqual({
      type: "contents",
      id: "expoConfig",
      hash: expect.any(String),
    });
    expect(document.js).toEqual({
      android: { hash: digest, fileCount: 1, files: [{ path: "src/App.tsx", digest }] },
    });
    const base = { hash: digest, workflow: "bare", autolinkedModules: ["native-kit@1.0.0"] };
    expect(document.base).toEqual({
      android: { ...base, lockfiles: [] },
      ios: { ...base, lockfiles: [{ file: "ios/Podfile.lock", digest }] },
    });
  });

  it("--baseline exits 0 when nothing moved and names what moved", async () => {
    const projectRoot = world.project(APP);
    const bundleDir = bundleFolder({ "module-manifest.android.json": manifest(...MODULES) });
    await run({ projectRoot, bundleDir, write: "baseline.json" });
    const compare = async () => {
      const compared = await run({ projectRoot, bundleDir, baseline: "baseline.json" });
      return { ...compared, delta: compared.output.split("Against baseline.json:\n")[1] };
    };

    const same = await compare();

    expect(same.exitCode).toBe(0);
    expect(same.delta).toBe(
      "native        unchanged\ndependencies  unchanged\njs android    unchanged\n" +
        "base android  unchanged\nbase ios      unchanged\n0 layer(s) changed\n",
    );

    writeFiles(projectRoot, { "yarn.lock": yarnLock("dayjs@1.11.0", "react@18.3.1") });
    const bumped = await compare();

    expect(bumped.exitCode).toBe(1);
    expect(bumped.delta).toBe(
      "native        unchanged\ndependencies  changed\n" +
        "  + dayjs 1.11.0\n  - left-pad 1.3.0\n  - loose 1.0.1, 1.2.0\n  ~ react 18.2.0 -> 18.3.1\n" +
        "js android    unchanged\nbase android  unchanged\nbase ios      unchanged\n" +
        "1 layer(s) changed\n",
    );

    fs.rmSync("yarn.lock");
    fs.rmSync("src/Old.tsx");
    autolinks("1.1.0");
    writeFiles(projectRoot, {
      "app.json": appJson(`${SECRET}-rotated`),
      "ios/Podfile": 'platform :ios, "16.0"\n',
      "ios/Podfile.lock": "PODS:\n  - React (0.81.0)\n",
      "src/App.tsx": "export const App = 2;",
      "src/New.tsx": "export const New = 1;",
      ".rnstorybook/main.ts": 'export default { stories: ["a", "b"] };',
    });
    bundleFolder({
      "module-manifest.android.json": manifest("src/App.tsx", "src/New.tsx", GENERATED),
      "module-manifest.ios.json": manifest("src/App.tsx"),
    });
    const moved = await compare();

    expect(moved.exitCode).toBe(1);
    const sections = moved.delta.split(/^(?=\S)/m);
    const section = (layer: string) => sections.find((each) => each.startsWith(layer));
    const changed = `${SHORT} -> ${SHORT}$`;
    for (const [layer, line] of [
      ["native", `^ {2}~ ios ${changed}`],
      ["native", "^ {2}~ expoConfig$"],
      ["dependencies", "^ {2}~ source yarn\\.lock -> node_modules$"],
      ["js android", `^ {2}~ src/App\\.tsx ${changed}`],
      ["js android", `^ {2}\\+ src/New\\.tsx ${SHORT}$`],
      ["js android", `^ {2}- src/Old\\.tsx ${SHORT}$`],
      ["js android", `^ {2}~ \\./\\.rnstorybook/main\\.ts ${changed}`],
      ["js ios", `^ {2}\\+ src/App\\.tsx ${SHORT}$`],
      ["base android", "^ {2}~ native-kit 1\\.0\\.0 -> 1\\.1\\.0$"],
      ["base ios", `^ {2}~ ios/Podfile\\.lock ${changed}`],
    ]) {
      expect(section(layer), layer).toMatch(new RegExp(line, "m"));
    }
    expect(moved.delta).not.toContain("storybook.requires");
    expect(moved.delta).toContain("6 layer(s) changed");
    expect(moved.output).not.toContain(SECRET);
  });

  it("a bad baseline, bundle folder or option pair is refused with no server call", async () => {
    // With no lockfile and nothing installed, only the ranges package.json declares are compared.
    const projectRoot = world.project(NOT_INSTALLED);
    await run({ projectRoot, write: "baseline.json" });
    writeFiles(projectRoot, {
      "package.json": { name: "app", dependencies: { "expo-crypto": "~2.0.0" } },
    });

    const moved = await run({ projectRoot, baseline: "baseline.json" });

    expect(moved.output).toMatch(
      new RegExp(`dependencies {2}changed\n {2}~ package\\.json ${SHORT} -> ${SHORT}\n`),
    );

    writeFiles(projectRoot, {
      "other-version.json": { formatVersion: 1 },
      "not-json.json": "{",
      "no-layers.json": { formatVersion: 3, native: {} },
      "broken/module-manifest.android.json": "{}",
      "empty/readme.txt": "",
    });
    const refusals: [Parameters<typeof fingerprint>[0], RegExp][] = [
      [
        { baseline: "other-version.json" },
        /format version 1, but this CLI reads format version 3.*sherlo fingerprint --write <file>/s,
      ],
      [{ baseline: "missing.json" }, /could not be read at missing\.json/],
      [{ baseline: "not-json.json" }, /not-json\.json is not valid JSON/],
      [{ baseline: "no-layers.json" }, /is missing its "dependencies" layer/],
      [{ bundleDir: "empty" }, /No module manifest found in empty.*--emit-bundle-dir <dir>/s],
      [{ bundleDir: "broken" }, /android module manifest .* is not a valid manifest/s],
      [{ layer: "dependencies", write: "out.json" }, /one digest and nothing else.*--write/s],
      [{ layer: "dependencies", baseline: "baseline.json" }, /nothing else.*--baseline/s],
      [{ layer: "dependencies", verbose: true }, /nothing else.*--verbose/s],
    ];
    for (const [options, reason] of refusals) {
      const refused = await run({ projectRoot, ...options });

      expect(refused.error?.message, JSON.stringify(options)).toMatch(reason);
      expect(refused.exitCode).toBe(1);
    }
    expect(fs.existsSync("out.json")).toBe(false);
    expect(world.service.requests()).toEqual([]);
  });
});
