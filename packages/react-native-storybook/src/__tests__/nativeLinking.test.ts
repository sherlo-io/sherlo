/**
 * What of the SDK's native code an app's build links: react-native.config.js as autolinking reads
 * it under each SHERLO_BUILD value, the reader of the app's Xcode projects behind it, and Android's
 * C++ linking.
 *
 * React Native's C++ autolinking writes one file for every build type, and it adds the folder the
 * SDK's config names (cmakeListsPath) to every one of them. Left to itself, that folder is the glue
 * the SDK's codegen writes into its build folder, which only a build that links Sherlo makes. So the
 * SDK names a folder it ships instead (android/cpp-autolinking), whose chooseGlue.cmake gives the
 * debug build the generated glue and every other build an empty stand-in under the same names. The
 * choice is run here for real, with cmake's script mode.
 */
import { spawnSync } from "node:child_process";
// The default import: the one object the config's own require reads, so a lookup can be stood in.
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { loadPlatformsWith } from "./linkingConfig";
import {
  APP_EXTENSION_PRODUCT_TYPE,
  type FixtureTarget,
  pbxprojWith,
  targetIdOf,
  UNIT_TEST_PRODUCT_TYPE,
} from "./xcodeProjectFixture";

const {
  APPLICATION_PRODUCT_TYPE,
  readNativeTargets,
  readXcodeProjects,
} = require("../../metro/xcodeProject");

// packages/react-native-storybook root: this file is at src/__tests__/.
const SDK_ROOT = path.resolve(__dirname, "..", "..");
const ANDROID_DIR = path.join(SDK_ROOT, "android");
const sdkPackage = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, "package.json"), "utf8"));
// React Native names everything it links for the module after the codegen's library name.
const LIBRARY_NAME: string = sdkPackage.codegenConfig.name;

const temporaryFolders: string[] = [];

/** A new temporary folder, removed after the test. */
function makeTemporaryFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-linking-"));
  temporaryFolders.push(folder);
  return folder;
}

afterEach(() => {
  for (const folder of temporaryFolders.splice(0)) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

/**
 * Lays a small app (ios/Podfile and ios/App.xcodeproj/project.pbxproj) in a temporary folder: an
 * application target named App with the configurations given, and the other targets after it.
 * Answers its iOS folder.
 */
function layApp(
  podfile: string,
  xcodeConfigurationNames: string[],
  otherTargets: FixtureTarget[] = [],
): string {
  const iosFolder = path.join(makeTemporaryFolder(), "ios");
  fs.mkdirSync(path.join(iosFolder, "App.xcodeproj"), { recursive: true });
  fs.writeFileSync(path.join(iosFolder, "Podfile"), podfile);
  fs.writeFileSync(
    path.join(iosFolder, "App.xcodeproj", "project.pbxproj"),
    pbxprojWith([
      {
        name: "App",
        productType: APPLICATION_PRODUCT_TYPE,
        configurations: xcodeConfigurationNames,
      },
      ...otherTargets,
    ]),
  );
  return iosFolder;
}

it("with the setting off or unset a release build links no Sherlo", () => {
  const podfile = (projectLine: string) => `target 'App' do\nend\n${projectLine}\n`;
  // The Podfile, the app target's configurations, the other targets, and the ones iOS links.
  const apps: Array<[string, string[], FixtureTarget[], string[]]> = [
    [
      podfile(
        "project 'App', 'dev.debug' => :debug, \"prod.debug\" => :debug, 'dev.release' => :release",
      ),
      ["dev.debug", "dev.release", "prod.debug"],
      [],
      ["dev.debug", "prod.debug"],
    ],
    [
      podfile("project 'App', 'Staging' => :debug"),
      ["Debug", "Release", "Staging"],
      [],
      ["Staging", "Debug"],
    ],
    [
      podfile(
        "project 'App', 'DEV.DEBUG' => :debug, 'PROD.DEBUG' => :debug, " +
          "'DEV.RELEASE' => :release, 'PROD.RELEASE' => :release",
      ),
      ["DEV.DEBUG", "DEV.RELEASE", "PROD.DEBUG", "PROD.RELEASE"],
      [
        {
          name: "AppTests",
          productType: UNIT_TEST_PRODUCT_TYPE,
          configurations: ["Debug", "Release"],
        },
        { name: "Widget", productType: APP_EXTENSION_PRODUCT_TYPE, configurations: ["Debug"] },
      ],
      ["DEV.DEBUG", "PROD.DEBUG"],
    ],
    // No debug configuration: iOS does not link the module.
    [podfile("project 'App', 'Debug' => :release"), ["Debug", "Release"], [], []],
  ];

  for (const value of [undefined, "off"]) {
    for (const [podfileText, configurations, otherTargets, linked] of apps) {
      const iosFolder = layApp(podfileText, configurations, otherTargets);

      expect(loadPlatformsWith(value, iosFolder).ios).toEqual(
        linked.length === 0 ? null : { configurations: linked },
      );
    }

    const { android } = loadPlatformsWith(value);
    expect(android.buildTypes).toEqual(["debug"]);
    expect(android.packageInstance).toContain(
      'Class.forName("io.sherlo.storybookreactnative.SherloModulePackage")',
    );
    expect(android.packageInstance).toContain("catch (Exception sherloNotLinked)");
    expect(android.packageInstance).toContain("Collections.emptyList()");
  }

  // Whatever sits above the temporary folder on this machine, no Podfile exists for the lookup.
  const noPodfileFolder = makeTemporaryFolder();
  const existsSync = fs.existsSync;
  const existsSyncSpy = vi
    .spyOn(fs, "existsSync")
    .mockImplementation((file) => !String(file).endsWith("Podfile") && existsSync(file));
  try {
    for (const value of [undefined, "off"]) {
      expect(loadPlatformsWith(value, noPodfileFolder).ios).toEqual({ configurations: ["Debug"] });
    }
  } finally {
    existsSyncSpy.mockRestore();
  }
});

it("with the setting on every configuration is linked and React Native's C++ linking is kept", () => {
  const iosFolder = layApp("project 'App', 'Debug' => :release\n", ["Debug", "Release"]);

  for (const value of ["storybook", "app-and-storybook"]) {
    const { ios, android } = loadPlatformsWith(value, iosFolder);

    expect(ios).toEqual({});
    expect(android.buildTypes).toBeUndefined();
    expect(android.packageInstance).toBeUndefined();
    expect(android.cmakeListsPath).toBeUndefined();
  }
});

/** The CMakeLists.txt Autolinking reads, from the package's android folder. */
const cmakeListsOfThePackage = () =>
  path.join(ANDROID_DIR, loadPlatformsWith(undefined).android.cmakeListsPath!);

it("Autolinking is given a CMake folder the package ships, with a stand-in library", () => {
  // It names a folder the package ships, never the build folder the codegen writes, which a
  // release build lacks.
  const cmakeListsFile = cmakeListsOfThePackage();
  const sharedFolder = path.dirname(cmakeListsFile);
  expect(path.relative(ANDROID_DIR, cmakeListsFile).startsWith("build")).toBe(false);
  expect(sdkPackage.files).toContain(path.relative(SDK_ROOT, sharedFolder) + "/**/*");

  // It adds the glue chooseGlue.cmake picks, and builds the stand-in under the names React
  // Native's generated file calls.
  const cmakeLists = fs.readFileSync(cmakeListsFile, "utf8");
  expect(cmakeLists).toContain('include("${CMAKE_CURRENT_LIST_DIR}/chooseGlue.cmake")');
  expect(cmakeLists).toContain('if(SHERLO_GLUE STREQUAL "generated")');
  expect(cmakeLists).toContain("add_library(react_codegen_" + LIBRARY_NAME + " OBJECT");
  const standIn = (extension: string) =>
    fs.readFileSync(path.join(sharedFolder, "stand-in", LIBRARY_NAME + extension), "utf8");
  expect(standIn(".h")).toContain(
    "std::shared_ptr<TurboModule> " +
      LIBRARY_NAME +
      "_ModuleProvider(const std::string &moduleName, const JavaTurboModule::InitParams &params);",
  );
  expect(standIn(".cpp")).toContain("return nullptr;");
});

// A machine without cmake cannot run the choice. GitHub's own machines carry it, so the pull
// request check always runs this, and fails on one that lacks it.
const onGitHubsMachine = process.env.RUNNER_ENVIRONMENT === "github-hosted";
const noCmake = !onGitHubsMachine && spawnSync("cmake", ["--version"]).status !== 0;

it.skipIf(noCmake)("the build type alone chooses the generated glue or the stand-in", () => {
  const sharedFolder = path.dirname(cmakeListsOfThePackage());

  /** Runs chooseGlue.cmake alone, as a build of `buildType` would, and answers what it chose. */
  const chooseGlue = (buildType: string, glueFolder: string) => {
    const run = spawnSync(
      "cmake",
      [
        "-DCMAKE_BUILD_TYPE=" + buildType,
        "-DGENERATED_GLUE_DIR=" + glueFolder,
        "-P",
        path.join(sharedFolder, "chooseGlue.cmake"),
      ],
      { encoding: "utf8" },
    );
    const output = run.stdout + run.stderr;
    return { succeeded: run.status === 0, glue: output.match(/SHERLO_GLUE=(\S+)/)?.[1], output };
  };

  // Folders standing in for the codegen's output: with its CMakeLists.txt, or empty.
  const leftByADebugBuild = makeTemporaryFolder();
  fs.writeFileSync(path.join(leftByADebugBuild, "CMakeLists.txt"), "# generated glue\n");
  const neverWritten = makeTemporaryFolder();

  expect(chooseGlue("Debug", leftByADebugBuild)).toMatchObject({
    succeeded: true,
    glue: "generated",
  });
  for (const releaseType of ["RelWithDebInfo", "Release"]) {
    expect(chooseGlue(releaseType, leftByADebugBuild).glue).toBe("stand-in");
    expect(chooseGlue(releaseType, neverWritten).glue).toBe("stand-in");
  }

  // A debug build without the generated glue stops, naming the file it lacks.
  const debugWithoutGlue = chooseGlue("Debug", neverWritten);
  expect(debugWithoutGlue.succeeded).toBe(false);
  expect(debugWithoutGlue.output).toContain(path.join(neverWritten, "CMakeLists.txt"));
});

it("an app's Xcode projects are read by native target, and an unreadable one declares none", () => {
  const pbxproj = pbxprojWith([
    {
      name: "App",
      productType: APPLICATION_PRODUCT_TYPE,
      configurations: ["DEV.DEBUG", "release"],
    },
    { name: "AppTests", productType: UNIT_TEST_PRODUCT_TYPE, configurations: ["Debug"] },
  ]);

  // Each target keeps its own configurations, never a name inside buildSettings.
  expect(readNativeTargets(pbxproj)).toEqual([
    {
      id: targetIdOf(0),
      name: "App",
      productType: APPLICATION_PRODUCT_TYPE,
      configurations: ["DEV.DEBUG", "release"],
    },
    {
      id: targetIdOf(1),
      name: "AppTests",
      productType: UNIT_TEST_PRODUCT_TYPE,
      configurations: ["Debug"],
    },
  ]);

  const iosFolder = makeTemporaryFolder();
  fs.mkdirSync(path.join(iosFolder, "App.xcodeproj"));
  fs.writeFileSync(path.join(iosFolder, "App.xcodeproj", "project.pbxproj"), pbxproj);
  fs.mkdirSync(path.join(iosFolder, "Empty.xcodeproj"));

  expect(readXcodeProjects(iosFolder)).toEqual([
    { container: "App.xcodeproj", targets: readNativeTargets(pbxproj) },
    { container: "Empty.xcodeproj", targets: [] },
  ]);
});

it("the Android package builds its module info by a direct constructor call", () => {
  const source = fs.readFileSync(
    path.join(ANDROID_DIR, "src/main/java/io/sherlo/storybookreactnative/SherloModulePackage.java"),
    "utf8",
  );

  // A lookup by reflection is what code shrinking strips.
  expect(source).toContain("new ReactModuleInfo(");
  expect(source).not.toMatch(/getConstructor|java\.lang\.reflect/);
});
