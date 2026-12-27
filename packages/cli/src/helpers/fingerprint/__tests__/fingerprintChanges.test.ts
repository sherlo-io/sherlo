/**
 * Which changes of an app move its fingerprint, and on which platform. Every case runs the real
 * `@expo/fingerprint` over real files; only the programs it starts are faked.
 */
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { OutsideWorld } from "../../../__tests__/outsideWorld";
import { writeFiles, type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import { computeBaseFingerprint } from "../index";
import {
  appJson,
  BARE,
  EXPO,
  hashes,
  hashesOf,
  install,
  openFingerprintWorld,
} from "./fingerprintProjects";

const SHERLO = "@sherlo/react-native-storybook";
const MASKED_VIEW = "@react-native-masked-view/masked-view";

type Hashes = Awaited<ReturnType<typeof hashes>>;

let world: OutsideWorld;

beforeEach(async () => {
  world = await openFingerprintWorld();
});

afterEach(() => world.close());

function movedFrom(before: Hashes, after: Hashes): string[] {
  return (["android", "ios"] as const).filter((each) => after[each] !== before[each]);
}

/**
 * Takes the project's fingerprint now, unless the caller already has it, and after each edit says
 * which platforms' fingerprints the edit moved.
 */
async function watching(projectRoot: string, taken?: Hashes) {
  let before = taken ?? (await hashes(projectRoot));
  return async (edit: ProjectFiles): Promise<string[]> => {
    writeFiles(projectRoot, edit);
    const after = await hashes(projectRoot);
    const moved = movedFrom(before, after);
    before = after;
    return moved;
  };
}

function reactNativeLinks(projectRoot: string, modules: string[]): void {
  const dependencies = Object.fromEntries(
    modules.map((name) => [
      name,
      {
        name,
        root: path.join(projectRoot, "node_modules", name),
        platforms: { android: {}, ios: name.endsWith("android-only") ? null : {} },
      },
    ]),
  );
  world.programs.on("npx", {
    argsInclude: "react-native config",
    stdout: JSON.stringify({ dependencies }),
  });
}

describe("what moves the fingerprint of an app", () => {
  it("a native change moves only its own platform", async () => {
    const project = world.project(BARE);
    const gradle = BARE["android/app/build.gradle"] as string;
    const plist = BARE["ios/App/Info.plist"] as string;

    const rows: [string, ProjectFiles, string[]][] = [
      [
        "an iOS native file",
        { "ios/App/Info.plist": plist.replace(">app<", ">renamed<") },
        ["ios"],
      ],
      [
        "only the CocoaPods version in Podfile.lock",
        { "ios/Podfile.lock": "PODS:\n  - boost (1.84.0)\n\nCOCOAPODS: 1.16.0\n" },
        [],
      ],
      ["a pod in Podfile.lock", { "ios/Podfile.lock": "PODS:\n  - boost (1.85.0)\n" }, ["ios"]],
      ["Gemfile.lock", { "Gemfile.lock": "GEM\n  specs:\n    cocoapods (1.16.0)\n" }, ["ios"]],
      [
        "an Android native file",
        { "android/app/build.gradle": gradle.replace("com.example", "com.renamed") },
        ["android"],
      ],
      [
        "JavaScript lockfiles and the Babel config",
        {
          "yarn.lock": 'left-pad@2.0.0:\n  version "2.0.0"\n',
          "package-lock.json": { lockfileVersion: 3 },
          "babel.config.js": "module.exports = { presets: [] };",
        },
        [],
      ],
    ];

    const movedBy = await watching(project);
    for (const [label, edit, moved] of rows) {
      expect(await movedBy(edit), label).toEqual(moved);
    }
  });

  it("a version bump of a bare project moves nothing", async () => {
    const gradle = BARE["android/app/build.gradle"] as string;
    const plist = BARE["ios/App/Info.plist"] as string;
    const movedBy = await watching(world.project(BARE));

    expect(
      await movedBy({
        "package.json": { name: "my-app", version: "2.0.0" },
        "android/app/build.gradle": gradle.replace("Code 1", "Code 2").replace("1.0.0", "2.0.0"),
        "ios/App/Info.plist": plist.replace("<string>1<", "<string>2<"),
      }),
    ).toEqual([]);
  });

  it("a linked native module moves the platforms it is linked on", async () => {
    const project = world.project(BARE);
    reactNativeLinks(project, ["maps", "camera-android-only", SHERLO]);
    install(project, "maps", "1.2.0");
    install(project, "camera-android-only", "0.4.0");
    install(project, SHERLO, "1.0.0");
    writeFiles(project, { [`node_modules/${SHERLO}/ios/Sherlo.m`]: "native code" });
    const linked = await computeBaseFingerprint(project);
    expect(linked.ios.preimage?.autolinkedModules).toEqual([
      expect.stringMatching(/^@sherlo\/react-native-storybook@[0-9a-f]{16}$/),
      "maps@1.2.0",
    ]);
    expect(linked.android.preimage?.autolinkedModules).toContain("camera-android-only@0.4.0");

    const movedBy = await watching(project, hashesOf(linked));
    const sherloVersion = { [`node_modules/${SHERLO}/package.json`]: { version: "1.1.0" } };
    expect(await movedBy(sherloVersion), "a Sherlo release with no native change").toEqual([]);
    expect(
      await movedBy({ [`node_modules/${SHERLO}/ios/Sherlo.m`]: "other native code" }),
      "Sherlo's native code",
    ).toEqual(["android", "ios"]);
    expect(
      await movedBy({ "node_modules/maps/package.json": { version: "1.3.0" } }),
      "a native module's version",
    ).toEqual(["android", "ios"]);
    reactNativeLinks(project, ["maps", SHERLO]);
    expect(await movedBy({}), "the list of modules").toEqual(["android"]);
  });

  it("a version bump of an Expo project moves nothing and a native key does", async () => {
    const expo = (changes: object = {}) =>
      world.project({
        ...EXPO,
        "app.json": appJson({
          version: "1.0.0",
          runtimeVersion: "1.0.0",
          android: { versionCode: 1 },
          ios: { buildNumber: "1" },
          ...changes,
        }),
      });
    const project = expo();
    const before = await hashes(project);
    const versions = expo({
      version: "2.0.0",
      runtimeVersion: "2.0.0",
      android: { versionCode: 2 },
      ios: { buildNumber: "2" },
    });
    const androidKey = expo({ android: { versionCode: 1, permissions: ["CAMERA"] } });
    const iosKey = expo({ ios: { buildNumber: "1", bitcode: false } });
    const sharedKey = expo({ name: "renamed" });

    expect(await hashes(versions), "versions").toEqual(before);
    expect(movedFrom(before, await hashes(androidKey)), "android key").toEqual(["android"]);
    expect(movedFrom(before, await hashes(iosKey)), "ios key").toEqual(["ios"]);
    expect(movedFrom(before, await hashes(sharedKey)), "shared key").toEqual(["android", "ios"]);

    world.programs.on("npx", {
      argsInclude: ["resolve", "ios"],
      stdout: '{"modules":[{"packageName":"expo-haptics"}]}',
    });
    install(project, "expo-haptics", "14.0.0");
    expect((await computeBaseFingerprint(project)).ios.preimage?.autolinkedModules).toEqual([
      "expo-haptics@14.0.0",
    ]);
  });

  it("files a build writes and SHERLO_BUILD move nothing", async () => {
    const project = world.project({
      ...BARE,
      "ios/App.xcworkspace/xcshareddata/swiftpm/Package.resolved": '{"pins":[]}',
    });
    reactNativeLinks(project, [SHERLO, MASKED_VIEW]);
    install(project, SHERLO, "1.0.0");
    install(project, MASKED_VIEW, "0.3.2");
    const maskedViewManifest = `node_modules/${MASKED_VIEW}/android/src/main/AndroidManifest.xml`;
    writeFiles(project, {
      [`node_modules/${SHERLO}/ios/Sherlo.m`]: "native code",
      [`node_modules/${SHERLO}/android/Sherlo.kt`]: "native code",
      [`node_modules/${MASKED_VIEW}/android/build.gradle`]: "rewrites the manifest",
      [maskedViewManifest]: '<manifest package="masked"/>',
    });

    const movedByBuild = await watching(project);
    expect(
      await movedByBuild({
        "android/.kotlin/errors/errors.log": "daemon died",
        "android/.gradle/8.10/checksums.lock": "lock",
        "android/app/build/outputs/app-debug.apk": "apk",
        "android/app/.cxx/Debug/build.ninja": "ninja",
        "ios/Pods/Manifest.lock": "PODS: []",
        "ios/build/generated/Provider.h": "// codegen",
        "ios/.xcode.env.local": "export NODE_BINARY=node",
        "ios/App.xcodeproj/xcuserdata/me.xcuserdatad/list.plist": "<dict/>",
        "ios/App.xcworkspace/xcshareddata/IDEWorkspaceChecks.plist": "<dict/>",
        [`node_modules/${SHERLO}/android/.cxx/Debug/out`]: "built",
        [`node_modules/${SHERLO}/ios/.DS_Store`]: "finder",
        [maskedViewManifest]: "<manifest/>",
      }),
    ).toEqual([]);
    expect(
      await movedByBuild({
        "ios/App.xcworkspace/xcshareddata/swiftpm/Package.resolved": '{"pins":[1]}',
      }),
      "a Swift package resolved again",
    ).toEqual(["ios"]);

    process.env.SHERLO_BUILD = "app-and-storybook";
    expect(await movedByBuild({}), "SHERLO_BUILD").toEqual([]);
  });
});
