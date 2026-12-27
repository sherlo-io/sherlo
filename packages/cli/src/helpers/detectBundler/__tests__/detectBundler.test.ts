/**
 * How the CLI learns, from a project's own files, which file to bundle and with
 * which bundler.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { afterEach, describe, expect, it } from "vitest";
import detectBundler, { detectEntryFile } from "..";
import { writeFiles, type ProjectFiles } from "../../../__tests__/outsideWorld/project";

const projects: string[] = [];

afterEach(() => {
  for (const root of projects.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function projectWith(files: ProjectFiles): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-detect-bundler-"));
  projects.push(root);
  writeFiles(root, files);
  return root;
}

const PBXPROJ = "ios/TestApp.xcodeproj/project.pbxproj";
const GRADLE = "android/app/build.gradle";

const iosPhase = (shellScript: string) => `/* Begin PBXShellScriptBuildPhase section */
    A1 /* Bundle React Native code and images */ = {
        isa = PBXShellScriptBuildPhase;
        shellScript = "${shellScript}";
    };
/* End PBXShellScriptBuildPhase section */`;

const EXPO_IOS = iosPhase(
  'export BUNDLE_COMMAND=\\"export:embed\\"\\nexport CLI_PATH=\\"../node_modules/@expo/cli/build/src/cli.js\\"\\n',
);
const RN_IOS = iosPhase(
  "export NODE_BINARY=node\\n../node_modules/react-native/scripts/react-native-xcode.sh",
);
const EXPO_ANDROID =
  'android { }\nreact {\n  bundleCommand = "export:embed"\n  entryFile = "index.js"\n}';
const RN_ANDROID = 'android { }\nreact {\n  entryFile = "index.js"\n}';
const RN_ANDROID_WITHOUT_REACT_BLOCK = "android { }\n// no react block";

const manifest = (contents: object): ProjectFiles => ({ "package.json": contents });

describe("detecting what to bundle", () => {
  it("the entry file is found", () => {
    const table: [string, ProjectFiles, string][] = [
      ["package.json names a main", manifest({ main: "index.ts" }), "index.ts"],
      ["package.json names no main", manifest({ dependencies: {} }), "index.js"],
      ["main is empty", manifest({ main: "" }), "index.js"],
      ["there is no package.json", {}, "index.js"],
    ];

    for (const [situation, files, entryFile] of table) {
      expect(detectEntryFile(projectWith(files)), situation).toBe(entryFile);
    }
  });

  it("the bundler is told from the native folders", () => {
    const table: [string, ProjectFiles, "expo" | "rn"][] = [
      ["both sides run Expo", { [PBXPROJ]: EXPO_IOS, [GRADLE]: EXPO_ANDROID }, "expo"],
      ["both sides run React Native", { [PBXPROJ]: RN_IOS, [GRADLE]: RN_ANDROID }, "rn"],
      ["only iOS, running Expo", { [PBXPROJ]: EXPO_IOS }, "expo"],
      ["only iOS, running React Native", { [PBXPROJ]: RN_IOS }, "rn"],
      ["only Android, running Expo", { [GRADLE]: EXPO_ANDROID }, "expo"],
      ["only Android, without a react block", { [GRADLE]: RN_ANDROID_WITHOUT_REACT_BLOCK }, "rn"],
      [
        "the Android app has no build.gradle, so iOS decides",
        { [PBXPROJ]: EXPO_IOS, "android/app/.gitkeep": "" },
        "expo",
      ],
      [
        "a managed Expo app with no native folders",
        {
          ...manifest({ dependencies: { expo: "*", "react-native": "*" } }),
          "app.config.js": "module.exports = {};",
        },
        "expo",
      ],
    ];

    for (const [situation, files, bundler] of table) {
      expect(detectBundler(projectWith(files)), situation).toBe(bundler);
    }

    expect(() => detectBundler(projectWith({ [PBXPROJ]: EXPO_IOS, [GRADLE]: RN_ANDROID }))).toThrow(
      "iOS and Android bundle commands disagree",
    );

    expect(() =>
      detectBundler(projectWith(manifest({ dependencies: { "react-native": "*" } }))),
    ).toThrow("Cannot determine bundler");
  });
});
