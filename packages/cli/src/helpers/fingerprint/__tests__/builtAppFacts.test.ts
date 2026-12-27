/**
 * What is read out of a built app: the facts that decide later whether a push can reuse it. Every
 * app here is a real one on disk, an iOS `.app` folder or an Android APK packed as a zip.
 */
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openOutsideWorld, type OutsideWorld } from "../../../__tests__/outsideWorld";
import { writeFiles, type ProjectFiles } from "../../../__tests__/outsideWorld/project";
import { zipFolder } from "../../../__tests__/zipFolder";
import { liveNativeBuild } from "../../../seams";
import {
  buildAxmlWithMetaData,
  type MetaData,
} from "../../../seams/__tests__/support/axmlManifest";

/** The first bytes of every Hermes bytecode file, as they lie on disk. */
const HERMES = Buffer.from([0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f, 0x60, 0, 0, 0]);
const PLAIN = "var __BUNDLE_START_TIME__ = Date.now();";
const APK_BUNDLE = "assets/index.android.bundle";

let world: OutsideWorld;
let projectRoot: string;
let built = 0;

beforeEach(async () => {
  world = await openOutsideWorld();
  projectRoot = world.project({ "package.json": { name: "app" } });
});

afterEach(async () => {
  await world.close();
});

type Files = Record<string, string | Buffer>;

function iosApp(files: Files): string {
  const app = path.join(world.root, `${++built}`, "Demo.app");
  writeFiles(app, files as ProjectFiles);
  return app;
}

function androidApk(files: Files): string {
  const folder = path.join(world.root, `${++built}`);
  writeFiles(folder, files as ProjectFiles);
  const apk = `${folder}.apk`;
  // A RAM bundle shows as a folder entry beside the bundle.
  zipFolder(apk, folder, { folderEntries: true });
  return apk;
}

function facts(binaryPath: string) {
  const android = binaryPath.endsWith(".apk");
  return liveNativeBuild.extractGateMetadataFor({
    binaryPath,
    projectRoot,
    platform: android ? "android" : "ios",
    bundlePath: android ? APK_BUNDLE : "main.jsbundle",
  });
}

describe("the facts read from a built app", () => {
  it("a Hermes bundle is told apart from a RAM or missing one", async () => {
    const apps: [string, string, string, boolean][] = [
      ["iOS Hermes", iosApp({ "main.jsbundle": HERMES }), "hbc", true],
      ["iOS plain", iosApp({ "main.jsbundle": PLAIN }), "plain-js", true],
      ["iOS RAM", iosApp({ "main.jsbundle": "require.unbundle;" }), "ram", true],
      ["iOS indexed", iosApp({ "main.jsbundle": '{"magicMapping":{}}' }), "ram", true],
      ["iOS no bundle", iosApp({ "Info.plist": "" }), "plain-js", false],
      ["Android Hermes", androidApk({ [APK_BUNDLE]: HERMES }), "hbc", true],
      ["Android plain", androidApk({ [APK_BUNDLE]: PLAIN }), "plain-js", true],
      [
        "Android RAM folder",
        androidApk({ [APK_BUNDLE]: PLAIN, "assets/index.android/js-modules/1.js": "" }),
        "ram",
        true,
      ],
      ["Android no bundle", androidApk({ "classes.dex": "" }), "plain-js", false],
      ["no such app", path.join(world.root, "gone.apk"), "plain-js", false],
    ];

    // Each app is read on its own, so all at once; here and below.
    const read = await Promise.all(apps.map(([, app]) => facts(app)));
    for (const [index, [name, , bundleFormat, hasEmbeddedBundle]] of apps.entries()) {
      expect(read[index], name).toMatchObject({
        derivedFrom: "binary",
        bundleFormat,
        hasEmbeddedBundle,
        buildMetadata: { buildMode: "release" },
      });
    }
  });

  it("the JS engine is read from the app config", async () => {
    const app = iosApp({ "main.jsbundle": PLAIN });
    const apk = androidApk({ [APK_BUNDLE]: PLAIN });
    const reactNative = (version: string): ProjectFiles => ({
      "node_modules/react-native/package.json": { name: "react-native", version },
    });
    const projects: [string, ProjectFiles, string, string][] = [
      ["app.json jsc", { "app.json": { expo: { jsEngine: "jsc" } } }, app, "jsc"],
      ["app.json hermes", { "app.json": { expo: { jsEngine: "hermes" } } }, app, "hermes"],
      ["app.config.js", { "app.config.js": "module.exports = {};" }, app, "jsc"],
      [
        "gradle.properties",
        {
          "android/app/build.gradle": "",
          "android/gradle.properties": "hermesEnabled=true\n",
          ...reactNative("0.69.0"),
        },
        apk,
        "hermes",
      ],
      [
        "Podfile",
        { "ios/Podfile": "use_react_native!(:hermes_enabled => true)", ...reactNative("0.69.0") },
        app,
        "hermes",
      ],
      ["old React Native", { "ios/Podfile": "", ...reactNative("0.69.0") }, app, "jsc"],
      ["React Native 0.70", { "ios/Podfile": "", ...reactNative("0.70.0") }, app, "hermes"],
    ];
    // Stands in for `expo config`, which is what evaluates an app.config.js.
    world.programs.on("npx", { argsInclude: "expo config", stdout: '{"jsEngine":"jsc"}' });

    for (const [name, files, binary, engineClass] of projects) {
      projectRoot = world.project(files);

      expect((await facts(binary)).engineClass, name).toBe(engineClass);
    }
  });

  it("expo-updates is read from the iOS plist and the Android manifest", async () => {
    const plist = (value: string) =>
      `<plist><dict>\n<key>EXUpdatesEnabled</key>\n  ${value}\n</dict></plist>`;
    const inBundle = (text: string) => iosApp({ "EXUpdates.bundle/Expo.plist": text });
    const iosApps: [string, string, boolean][] = [
      ["<true/>", inBundle(plist("<true/>")), true],
      ["<true />", inBundle(plist("<true />")), true],
      ["YES", inBundle(plist("<string>YES</string>")), true],
      [
        "no key: on by default",
        inBundle("<plist><dict><key>Other</key><true/></dict></plist>"),
        true,
      ],
      ["<false/>", inBundle(plist("<false/>")), false],
      ["<false />", inBundle(plist("<false />")), false],
      ["NO", inBundle(plist("<string>NO</string>")), false],
      ["not a yes or no", inBundle(plist("<integer>1</integer>")), false],
      ["plist at the top of the app", iosApp({ "Expo.plist": plist("<true/>") }), true],
      ["no plist", iosApp({ "main.jsbundle": PLAIN }), false],
    ];
    const readFromPlists = await Promise.all(iosApps.map(([, app]) => facts(app)));
    for (const [index, [name, , enabled]] of iosApps.entries()) {
      expect(readFromPlists[index].expoUpdatesEnabled, name).toBe(enabled);
    }

    const enabled = "expo.modules.updates.ENABLED";
    const other: MetaData[] = [
      { name: "expo.modules.updates.EXPO_RUNTIME_VERSION", valueString: "1.0.0" },
      { name: "expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH", valueString: "ALWAYS" },
      { name: "com.other.KEY", valueBoolean: true },
    ];
    const manifests: [string, MetaData[], boolean][] = [
      ["true", [{ name: enabled, valueBoolean: true }], true],
      ['"true" after others', [...other, { name: enabled, valueString: "true" }], true],
      ["false first", [{ name: enabled, valueBoolean: false }, ...other], false],
      ["false after others", [...other, { name: enabled, valueBoolean: false }], false],
      ['"false"', [{ name: enabled, valueString: "false" }, ...other], false],
      ["not a yes or no", [{ name: enabled, valueString: "maybe" }], false],
      ["only other entries", other, false],
      ["no entries", [], false],
    ];
    const readFromManifests = await Promise.all(
      manifests.map(([, metaData]) =>
        facts(androidApk({ "AndroidManifest.xml": buildAxmlWithMetaData(metaData) })),
      ),
    );
    for (const [index, [name, , expected]] of manifests.entries()) {
      expect(readFromManifests[index].expoUpdatesEnabled, name).toBe(expected);
    }
    const unreadable = androidApk({ "AndroidManifest.xml": Buffer.alloc(4) });
    expect((await facts(unreadable)).expoUpdatesEnabled, "unreadable manifest").toBe(false);
  });

  it("the SDK protocol version drops the prerelease part", async () => {
    const sherlo = JSON.stringify({ version: "3.0.0-alpha.0" });
    const expo = JSON.stringify({ sdkVersion: "52.0.0" });

    for (const app of [
      iosApp({ "assets/sherlo.json": sherlo, "EXConstants.bundle/app.config": expo }),
      androidApk({ "assets/sherlo.json": sherlo, "assets/app.config": expo }),
    ]) {
      // A push of JavaScript alone sends the installed SDK's major.minor.patch, so these must match.
      expect(await facts(app), app).toMatchObject({
        sdkProtocolVersion: "3.0.0",
        buildMetadata: { buildMode: "release", expoSdkVersion: "52.0.0" },
      });
    }
  });
});
