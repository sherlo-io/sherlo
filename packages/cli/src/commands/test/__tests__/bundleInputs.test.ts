/**
 * What a bundle is made of, as the CLI writes it down: the digests of the dependencies, the app
 * source and the native inputs, the versions, and the base fingerprint. One machine writes them and
 * another compares them, so the same inputs must always give the same answer.
 */
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import { writeFiles, type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import {
  buildBundles,
  computeAppSourceClosure,
  computeDependencyClosure,
  digestNativeInputs,
  emitBundleDir,
  findCliVersionFrom,
  readCliVersion,
  resolveBaseFingerprintForSuppliedBundle,
} from "..";

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

it("the same inputs give the same pinned digest", () => {
  // The digests are pinned: a sidecar written by one CLI is compared by another.
  const installed = {
    "node_modules/react/package.json": { name: "react", version: "18.2.0" },
    "node_modules/@scope/lib/package.json": { name: "@scope/lib", version: "2.1.0" },
    "node_modules/react/node_modules/loose/package.json": { name: "loose", version: "1.0.1" },
    "node_modules/loose/package.json": { name: "loose", version: "1.2.0" },
  };
  const fromTree = computeDependencyClosure(world.project(installed));

  expect(fromTree.source).toBe("node_modules");
  expect(fromTree.hash).toBe("4afaaf1efe61d17302996c4c0ed9cf7f01a10c6faaebbdeb16d61bfb14a5aaa0");

  // The lockfile resolves the same set and wins over the tree, which here holds another react.
  const fromLockfile = computeDependencyClosure(
    world.project({
      ...installed,
      "node_modules/react/package.json": { name: "react", version: "18.3.1" },
      "yarn.lock": [
        "# yarn lockfile v1",
        "",
        '"@scope/lib@^2.1.0":',
        '  version "2.1.0"',
        "",
        "loose@^1.0.0:",
        '  version "1.0.1"',
        "",
        "loose@^1.2.0:",
        '  version "1.2.0"',
        "",
        "react@^18.2.0:",
        '  version "18.2.0"',
        "",
      ].join("\n"),
    }),
  );

  expect(fromLockfile.source).toBe("yarn.lock");
  expect(fromLockfile.hash).toBe(fromTree.hash);

  const declared = computeDependencyClosure(
    world.project({
      "package.json": {
        name: "p",
        dependencies: { react: "18.2.0" },
        devDependencies: { typescript: "5.0.0" },
      },
    }),
  );

  expect(declared.source).toBe("package.json");
  expect(declared.hash).toBe("1b1f9e775631a5fc39876fc70cbff8fcd31f6a8248d303d3630a3ffbd00c719e");

  const app = world.project({
    "src/App.tsx": "export default 1;\n",
    "index.js": "console.log(1);\n",
  });
  const source = computeAppSourceClosure({
    projectRoot: app,
    // A dependency is the lockfile's to answer for; a file that is gone is recorded as missing.
    modulePaths: ["src/App.tsx", "index.js", "node_modules/react/index.js", "src/Gone.tsx"],
  });

  expect(source.hash).toBe("3bb22b9afcc002f7cc0e73f1916e659f50b3e307a7e0e708d522c6f6a1622a2b");
  expect(source.fileCount).toBe(3);
  expect(JSON.stringify(source)).not.toContain("console.log");

  // A generated file counts by what it is generated from, so a tree without it agrees.
  const withGenerated = world.project({
    ".rnstorybook/main.ts": "export default {};\n",
    ".rnstorybook/storybook.requires.ts": "// generated\n",
  });
  const generatedDigest = () =>
    computeAppSourceClosure({
      projectRoot: withGenerated,
      modulePaths: ["index.js", "./.rnstorybook/storybook.requires.ts"],
      generatedFiles: {
        "./.rnstorybook/storybook.requires.ts": {
          generatedBy: "storybook-requires",
          inputs: ["./.rnstorybook/main.ts"],
        },
      },
    }).hash;
  const beforeRemoving = generatedDigest();
  fs.rmSync(path.join(withGenerated, ".rnstorybook/storybook.requires.ts"));

  expect(generatedDigest()).toBe(beforeRemoving);

  // A workspace package kept outside the project folder is app source too.
  const project = world.project({ "src/App.tsx": "export default 1;\n" });
  writeFiles(path.join(project, ".."), { "ui/Badge.ts": "export const badge = 1;\n" });
  const outsideDigest = () =>
    computeAppSourceClosure({
      projectRoot: project,
      modulePaths: ["src/App.tsx", "../ui/Badge.ts"],
    }).hash;
  const beforeEditing = outsideDigest();
  writeFiles(path.join(project, ".."), { "ui/Badge.ts": "export const badge = 2;\n" });

  expect(outsideDigest()).not.toBe(beforeEditing);
});

it("every package manager's lockfile is read", () => {
  const table: [string, string, string, Record<string, string>][] = [
    [
      "yarn berry",
      "yarn.lock",
      [
        "__metadata:",
        "  version: 8",
        "",
        '"@esbuild/darwin-arm64@npm:0.27.3":',
        "  version: 0.27.3",
        "  conditions: os=darwin & cpu=arm64",
        "",
        '"@sherlo/react-native-storybook@npm:@sherlo-io/react-native-storybook@2.0.2-test.5":',
        "  version: 2.0.2-test.5",
        "",
        '"react-native@npm:^0.76.0, react-native@npm:0.76.5":',
        "  version: 0.76.5",
        "",
        '"resolve@patch:resolve@npm%3A1.22.8#optional!builtin<compat/resolve>":',
        "  version: 1.22.8",
        "",
      ].join("\n"),
      {
        "@esbuild/darwin-arm64": "0.27.3",
        "@sherlo/react-native-storybook": "2.0.2-test.5",
        "react-native": "0.76.5",
        resolve: "1.22.8",
      },
    ],
    [
      "yarn classic",
      "yarn.lock",
      [
        "# yarn lockfile v1",
        "",
        '"@babel/core@^7.20.0", "@babel/core@^7.23.0":',
        '  version "7.24.0"',
        "  dependencies:",
        '    "@babel/parser" "^7.24.0"',
        "",
        "loose@^1.0.0:",
        '  version "1.0.1"',
        "",
        "loose@^1.2.0:",
        '  version "1.2.0"',
        "",
      ].join("\n"),
      { "@babel/core": "7.24.0", loose: "1.0.1, 1.2.0" },
    ],
    [
      "npm v3",
      "package-lock.json",
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          "": { name: "app", version: "1.0.0" },
          "packages/shared": { name: "@app/shared", version: "1.0.0" },
          "node_modules/@app/shared": { resolved: "packages/shared", link: true },
          "node_modules/@scope/lib": { version: "2.1.0" },
          "node_modules/@scope/lib/node_modules/loose": { version: "1.0.1" },
          "node_modules/loose": { version: "1.2.0" },
          "node_modules/fsevents": { version: "2.3.3", optional: true, os: ["darwin"] },
        },
      }),
      { "@scope/lib": "2.1.0", fsevents: "2.3.3", loose: "1.0.1, 1.2.0" },
    ],
    [
      "npm v1",
      "package-lock.json",
      JSON.stringify({
        lockfileVersion: 1,
        dependencies: {
          "@scope/lib": { version: "2.1.0", dependencies: { loose: { version: "1.0.1" } } },
          loose: { version: "1.2.0" },
        },
      }),
      { "@scope/lib": "2.1.0", loose: "1.0.1, 1.2.0" },
    ],
    [
      "pnpm v9",
      "pnpm-lock.yaml",
      [
        "lockfileVersion: '9.0'",
        "",
        "packages:",
        "",
        "  react@18.2.0:",
        "    resolution: {integrity: sha512-abc}",
        "",
        "  '@scope/lib@2.1.0(react@18.2.0)':",
        "    resolution: {integrity: sha512-def}",
        "",
        "snapshots:",
        "",
        "  react@18.2.0: {}",
        "",
      ].join("\n"),
      { "@scope/lib": "2.1.0", react: "18.2.0" },
    ],
    [
      "pnpm v6",
      "pnpm-lock.yaml",
      [
        "lockfileVersion: '6.0'",
        "",
        "packages:",
        "",
        "  /react@18.2.0:",
        "    resolution: {integrity: sha512-abc}",
        "",
        "  /@scope/lib@2.1.0(react@18.2.0):",
        "    resolution: {integrity: sha512-def}",
        "",
      ].join("\n"),
      { "@scope/lib": "2.1.0", react: "18.2.0" },
    ],
    [
      "pnpm v5",
      "pnpm-lock.yaml",
      [
        "lockfileVersion: 5.4",
        "",
        "packages:",
        "",
        "  /loose/1.0.1_react@18.2.0:",
        "    resolution: {integrity: sha512-ghi}",
        "",
        "  /@scope/old/0.9.0:",
        "    resolution: {integrity: sha512-jkl}",
        "",
      ].join("\n"),
      { "@scope/old": "0.9.0", loose: "1.0.1" },
    ],
  ];
  const versionsIn = (projectRoot: string) => {
    const { source, packages } = computeDependencyClosure(projectRoot);
    return {
      source,
      versions: Object.fromEntries(
        (packages ?? []).map(({ name, versions }) => [name, versions.join(", ")]),
      ),
    };
  };

  for (const [format, file, lockfile, versions] of table) {
    expect(versionsIn(world.project({ [file]: lockfile })), format).toEqual({
      source: file,
      versions,
    });
  }

  // In a workspace the lockfile sits above the package.
  const workspace = world.project({ "pnpm-lock.yaml": table[4][2] });
  writeFiles(workspace, { "apps/mobile/package.json": { name: "mobile" } });

  expect(versionsIn(path.join(workspace, "apps/mobile"))).toEqual({
    source: "pnpm-lock.yaml",
    versions: table[4][3],
  });
});

it("the CLI and SDK versions are read, never guessed", async () => {
  const SDK = "node_modules/@sherlo/react-native-storybook";
  const installedSdk = (packageJson: object | string): ProjectFiles => ({
    [`${SDK}/index.js`]: "",
    [`${SDK}/package.json`]: packageJson,
  });
  const sdkOfVersion = (version?: string) =>
    installedSdk({ name: "@sherlo/react-native-storybook", version });
  const table: [string, ProjectFiles, string | undefined][] = [
    ["a release", sdkOfVersion("2.0.1"), "2.0.1"],
    ["a test build", sdkOfVersion("2.0.1-test.29194907781"), "2.0.1"],
    ["a dev build", sdkOfVersion("2.0.1-dev.42"), "2.0.1"],
    [
      "an aliased install",
      installedSdk({ name: "@sherlo-io/react-native-storybook", version: "1.4.0" }),
      "1.4.0",
    ],
    ["not installed", {}, undefined],
    ["unreadable", { [`${SDK}/index.js`]: "", [`${SDK}/package.json/.gitkeep`]: "" }, undefined],
    ["invalid", installedSdk("{ this is not json"), undefined],
    ["no version", sdkOfVersion(undefined), undefined],
    ["not a version", sdkOfVersion("not-a-version"), undefined],
    ["no patch number", sdkOfVersion("2.0"), undefined],
    ["a letter for a number", sdkOfVersion("2.x.1"), undefined],
  ];
  world.programs.on("npx", { writes: [{ afterFlag: "--bundle-output", content: "the app" }] });

  for (const [situation, files, version] of table) {
    const projectRoot = world.project(files);
    const run = await world.run(() =>
      buildBundles({ projectRoot, platformsToTest: ["ios"], buildSettings: {} }),
    );

    expect(run.exitCode, situation).toBe(0);
    expect(run.value!.gateMetadata.ios!.requiredSdkProtocolVersion, situation).toBe(version);
  }

  // The CLI installed in an app: its own version, not the app's, under either of its names.
  const cliIn = (name: string, version: string) =>
    path.join(
      world.project({
        "package.json": { name: "my-app", version: "1.2.0" },
        "node_modules/sherlo/package.json": { name, version },
        "node_modules/sherlo/dist/index.js": "",
      }),
      "node_modules/sherlo/dist",
    );

  expect(findCliVersionFrom(cliIn("sherlo", "2.0.2"))).toBe("2.0.2");
  expect(findCliVersionFrom(cliIn("@sherlo-io/cli", "2.1.0-test.4"))).toBe("2.1.0-test.4");
  expect(findCliVersionFrom(world.project({ "src/index.js": "" }))).toBeNull();
  expect(readCliVersion()).toBe(require("../../../../package.json").version);
});

it("only a native change moves the native digest", () => {
  const projectRoot = world.project({
    "ios/Podfile": "platform :ios",
    "ios/App/Info.plist": "<plist/>",
    "android/gradle.properties": "hermesEnabled=true",
    "yarn.lock": "# lockfile\n",
  });
  const paths = ["ios", "android/gradle.properties", "yarn.lock"];
  const digest = () => digestNativeInputs({ projectRoot, paths });
  const before = digest();

  expect(digestNativeInputs({ projectRoot, paths: [...paths].reverse() })).toBe(before);

  // Build output and caches are on a build machine and not in a checkout.
  writeFiles(projectRoot, {
    "ios/Pods/Foo/Foo.h": "// pod",
    "ios/build/App.app/App": "binary",
    "ios/.DS_Store": "junk",
  });
  expect(digest()).toBe(before);

  writeFiles(projectRoot, { "ios/App/Info.plist": "<plist><key>changed</key></plist>" });
  const afterTheChange = digest();
  expect(afterTheChange).not.toBe(before);

  fs.rmSync(path.join(projectRoot, "android"), { recursive: true });
  expect(digest()).not.toBe(afterTheChange);
});

it("a recorded fingerprint is trusted while its inputs hold", async () => {
  const installed = {
    "node_modules/react-native/package.json": { name: "react-native", version: "0.76.0" },
  };
  const projectRoot = world.project({
    "package.json": {
      name: "my-app",
      main: "index.js",
      dependencies: { "react-native": "0.76.0" },
    },
    "app.json": { name: "my-app" },
    "yarn.lock": "# lockfile\n",
    "ios/Podfile": "platform :ios",
    "android/gradle.properties": "hermesEnabled=true",
    ...installed,
  });
  const fingerprintOf = (hash: string) => ({
    hash,
    nativeFingerprint: "the-native-fingerprint",
    preimage: {
      workflow: "bare" as const,
      nativeSources: [
        { type: "dir" as const, id: "ios", hash: "h-ios" },
        { type: "file" as const, id: "android/gradle.properties", hash: "h-gradle" },
        // Installed code is the lockfile's to answer for, and resolved values are no file.
        { type: "dir" as const, id: "node_modules/react-native/android", hash: "h-module" },
        { type: "contents" as const, id: "expoConfig", hash: "h-config" },
      ],
      lockfiles: [{ file: "yarn.lock", digest: "h-lock" }],
      autolinkedModules: [],
      nativeFolderFiles: [],
    },
  });
  const emitted = async (
    baseFingerprints: Parameters<typeof emitBundleDir>[0]["baseFingerprints"],
  ) => {
    world.programs.on("npx", {
      writes: [
        { afterFlag: "--bundle-output", content: "the app" },
        {
          path: "node_modules/.cache/sherlo/module-manifest.json",
          content: JSON.stringify({
            version: 1,
            header: {},
            moduleHashes: {},
            storyClosures: {},
          }),
        },
      ],
    });
    const bundleDir = fs.mkdtempSync(path.join(world.root, "bundles-"));
    const run = await world.run(() =>
      emitBundleDir({
        projectRoot,
        platformsToTest: ["android", "ios"],
        bundleDir,
        baseFingerprints,
        buildSettings: {},
      }),
    );
    expect(run.error).toBeUndefined();
    return bundleDir;
  };
  const resolve = (bundleDir: string) =>
    resolveBaseFingerprintForSuppliedBundle({
      bundleDir,
      projectRoot,
      platforms: ["android", "ios"],
      command: "test",
    });
  const bundleDir = await emitted({
    android: fingerprintOf("android-base"),
    ios: fingerprintOf("ios-base"),
  });

  // The accepting machine: the same checkout, nothing installed.
  fs.rmSync(path.join(projectRoot, "node_modules"), { recursive: true });
  const trusted = await resolve(bundleDir);

  expect(trusted.android.hash).toBe("android-base");
  expect(trusted.ios.hash).toBe("ios-base");
  expect(trusted.ios.nativeFingerprint).toBe("the-native-fingerprint");

  for (const [file, changed] of [
    ["ios/Podfile", "platform :ios, '16.0'"],
    ["app.json", '{ "name": "renamed" }'],
  ]) {
    const original = fs.readFileSync(path.join(projectRoot, file), "utf8");
    writeFiles(projectRoot, { [file]: changed });

    const { android } = await resolve(bundleDir);

    expect(android.hash, file).toBeNull();
    expect(android.debugMessage, file).toContain(
      "the native inputs it was computed over have changed",
    );
    expect(android.debugMessage, file).toContain("needs the project installed");
    writeFiles(projectRoot, { [file]: original });
  }

  writeFiles(projectRoot, installed);
  const onlyAndroidRecorded = await emitted({
    android: fingerprintOf("android-base"),
    ios: { hash: null, debugMessage: "no native folder" },
  });
  fs.rmSync(path.join(projectRoot, "node_modules"), { recursive: true });

  for (const folder of [onlyAndroidRecorded, path.join(world.root, "no-such-folder")]) {
    const { ios } = await resolve(folder);

    expect(ios.hash).toBeNull();
    expect(ios.debugMessage).toContain("not every platform sidecar records one");
  }

  // With the project installed, a changed input gives a freshly computed fingerprint.
  writeFiles(projectRoot, { ...installed, "ios/Podfile": "platform :ios, '16.0'" });
  world.programs.on("npx", { argsInclude: "config", stdout: '{ "dependencies": {} }' });
  const fresh = await resolve(bundleDir);

  expect(fresh.android.hash).toMatch(/^[0-9a-f]{20,}$/);
});
