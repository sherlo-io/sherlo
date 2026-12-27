/**
 * THE APP BUILD ON THIS MACHINE.
 *
 * Gradle, `xcodebuild`, `pod`, `bundle`, `plutil`, `java`, `eas` and `npx` are one shell script
 * here: it notes every call, keeps the variables the last call of each program got, and answers as
 * the test says. The project, the local build cache and git are real.
 */
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { APPLICATION_PRODUCT_TYPE } from "../../../../react-native-storybook/metro/xcodeProject";
import {
  APP_EXTENSION_PRODUCT_TYPE,
  pbxprojWith,
  UNIT_TEST_PRODUCT_TYPE,
} from "../../../../react-native-storybook/src/__tests__/xcodeProjectFixture";
import { openOutsideWorld, type OutsideWorld } from "../../__tests__/outsideWorld";
import { buildApps } from "../../commands/test/appBuild";
import {
  buildEnvironment,
  easBuildIdIn,
  iosBuildConfiguration,
  liveAppBuilder,
  pickIosConfiguration,
  pickIosScheme,
  readIosAppTargetFromFiles,
} from "..";
import { schemeXmlWith } from "./xcodeSchemeFixture";

// One script file for the whole test file: macOS checks every new program file the first time it
// starts, which takes longer than the start itself.
const scriptFolder = fs.mkdtempSync(path.join(os.tmpdir(), "build-tools-"));
const scriptFile = path.join(scriptFolder, "tool.sh");
fs.writeFileSync(
  scriptFile,
  [
    "#!/bin/sh",
    "name=${0##*/}",
    'line="$name $*"',
    'printf \'%s\\036\' "$line" >> "$FAKE_TOOLS/log"',
    'env > "$FAKE_TOOLS/env-$name"',
    '. "$FAKE_TOOLS/answers.sh"',
    "",
  ].join("\n"),
  { mode: 0o755 },
);
afterAll(() => fs.rmSync(scriptFolder, { recursive: true, force: true }));

/** A shell pattern part that a call holds, and what the program then does. */
type Answer = [part: string, shell: string];

const LINKED = 'OTHER_LDFLAGS = -l"sherlo-react-native-storybook"\n';
const APK = ".sherlo/build/android/app-release.apk";
const platform = Object.getOwnPropertyDescriptor(process, "platform")!;

let world: OutsideWorld;
let tools: string;
let projectRoot: string;
let products: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  tools = path.join(world.root, "build-tools");
  fs.mkdirSync(tools);
  for (const tool of ["java", "xcodebuild", "pod", "bundle", "plutil", "eas", "npx"]) {
    fs.symlinkSync(scriptFile, path.join(tools, tool));
  }
  process.env.FAKE_TOOLS = tools;
  process.env.PATH = `${tools}${path.delimiter}${process.env.PATH}`;
  products = path.join(world.root, "xcode-products");
  projectRoot = world.project({ "package.json": { name: "app" } });
  answers();
});

afterEach(async () => {
  vi.restoreAllMocks();
  Object.defineProperty(process, "platform", platform);
  await world.close();
});

/** What the programs answer; `first` answers win over the usual ones. */
function answers(...first: Answer[]): void {
  const cases = [...first, ...usualAnswers()].map(
    ([part, shell]) => `  *'${part}'*)\n${shell}\n  ;;`,
  );
  fs.writeFileSync(path.join(tools, "answers.sh"), `case "$line" in\n${cases.join("\n")}\nesac\n`);
}

/** Gradle writes a release APK; Xcode builds `App.app` outside the project, with an Expo.plist. */
function usualAnswers(): Answer[] {
  const outputs = "app/build/outputs/apk/release";
  const settings = [
    { target: "Pods", buildSettings: { WRAPPER_NAME: "Pods.framework" } },
    // A Watch app comes first: it is an .app too, built for the watchOS simulator.
    {
      target: "Watch",
      buildSettings: {
        TARGET_BUILD_DIR: path.join(world.root, "watch"),
        WRAPPER_NAME: "Watch.app",
        PLATFORM_NAME: "watchsimulator",
      },
    },
    {
      target: "App",
      buildSettings: {
        TARGET_BUILD_DIR: products,
        WRAPPER_NAME: "App.app",
        PLATFORM_NAME: "iphonesimulator",
      },
    },
  ];
  // A destination warning as xcodebuild prints it, brackets and all, before the JSON.
  const warning =
    "--- xcodebuild: WARNING: Using the first of multiple matching destinations:\n" +
    "{ platform:macOS, arch:arm64, variant:Designed for [iPad,iPhone], id:0000 }\n";
  fs.writeFileSync(path.join(tools, "settings.txt"), warning + JSON.stringify(settings));
  return [
    [
      "gradlew -I",
      `mkdir -p ${outputs}; printf 'apk bytes' > ${outputs}/app-release.apk
       printf '{"elements":[{"outputFile":"app-release.apk"}]}' > ${outputs}/output-metadata.json`,
    ],
    ["-showBuildSettings", 'cat "$FAKE_TOOLS/settings.txt"'],
    [
      "CODE_SIGNING_ALLOWED=NO",
      `mkdir -p "${products}/App.app"; printf plist > "${products}/App.app/Expo.plist"`,
    ],
  ];
}

function calls(program = ""): string[] {
  const log = path.join(tools, "log");
  if (!fs.existsSync(log)) return [];
  const all = fs.readFileSync(log, "utf8").split("\x1e").filter(Boolean);
  return all.filter((call) => call.startsWith(program));
}

const forgetCalls = () => fs.rmSync(path.join(tools, "log"), { force: true });

/** The variables the last call of a program got. */
function envOf(program: string): Record<string, string> {
  const lines = fs.readFileSync(path.join(tools, `env-${program}`), "utf8").split("\n");
  return Object.fromEntries(
    lines.map((line) => [line.split("=")[0], line.slice(line.indexOf("=") + 1)]),
  );
}

function write(file: string, content: string | object): void {
  const filePath = path.join(projectRoot, file);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, typeof content === "string" ? content : JSON.stringify(content));
}

const read = (file: string) => fs.readFileSync(path.join(projectRoot, file), "utf8");
const exists = (file: string) => fs.existsSync(path.join(projectRoot, file));

function gradleWrapper(): void {
  fs.mkdirSync(path.join(projectRoot, "android"), { recursive: true });
  fs.symlinkSync(scriptFile, path.join(projectRoot, "android/gradlew"));
}

type Compile = Parameters<typeof liveAppBuilder.compile>[0];

function buildAndroid(extra: Partial<Compile> = {}) {
  if (!exists("android/gradlew")) gradleWrapper();
  return liveAppBuilder.compile({
    platform: "android",
    projectRoot,
    env: {},
    logPath: ".sherlo/build-android.log",
    ...extra,
  });
}

function buildIos(extra: Partial<Compile> = {}) {
  fs.mkdirSync(path.join(projectRoot, "ios/App.xcworkspace"), { recursive: true });
  return liveAppBuilder.compile({
    platform: "ios",
    projectRoot,
    env: {},
    logPath: ".sherlo/build-ios.log",
    ios: { scheme: "App", configuration: "Release" },
    ...extra,
  });
}

/** The project file and the App scheme: the app, its tests and its widget. */
function xcodeProject(configurations: string[], archiveConfiguration?: string): void {
  write(
    "ios/App.xcodeproj/project.pbxproj",
    pbxprojWith([
      { name: "App", productType: APPLICATION_PRODUCT_TYPE, configurations },
      {
        name: "AppTests",
        productType: UNIT_TEST_PRODUCT_TYPE,
        configurations: ["Debug", "Release"],
      },
      { name: "Widget", productType: APP_EXTENSION_PRODUCT_TYPE, configurations: ["Release"] },
    ]),
  );
  write(
    "ios/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme",
    schemeXmlWith([1, 0, 2], archiveConfiguration),
  );
}

/** Pods installed and matching the lock, with Sherlo linked into one configuration. */
function installedPods(configuration: string): void {
  write("ios/Podfile.lock", "PODS: one\n");
  write("ios/Pods/Manifest.lock", "PODS: one\n");
  write(`ios/Pods/Target Support Files/Pods-App/Pods-App.${configuration}.xcconfig`, LINKED);
}

/** Fails loudly on a build that failed where the test reads why. */
function linesOf(result: Awaited<ReturnType<typeof liveAppBuilder.compile>>): string[] {
  if (result.ok) throw new Error("the build did not fail");
  return result.lastLines;
}

async function waitForFile(file: string): Promise<void> {
  // setImmediate stays real under the frozen clock.
  while (!fs.existsSync(file)) await new Promise(setImmediate);
}

it("Gradle lists flavor tasks only when there are flavors", async () => {
  gradleWrapper();
  write("android/app/build.gradle", "android { }");
  expect(await liveAppBuilder.listAndroidFlavorTasks(projectRoot)).toEqual([]);
  expect(calls()).toEqual([]);

  write("android/app/build.gradle.kts", "android { productFlavors { } }");
  answers([
    ":app:tasks",
    `printf '%s\\n' 'assembleRelease - all' 'assembleDevRelease - dev' 'assembleDevDebug - dev' \\
     'assembleProdRelease - prod' 'assembleProdRelease - twice'; pwd > "$FAKE_TOOLS/cwd"`,
  ]);
  expect(await liveAppBuilder.listAndroidFlavorTasks(projectRoot)).toEqual([
    ":app:assembleDevRelease",
    ":app:assembleProdRelease",
  ]);
  expect(calls()).toEqual(["gradlew :app:tasks --all"]);
  expect(fs.readFileSync(path.join(tools, "cwd"), "utf8").trim()).toBe(
    path.join(projectRoot, "android"),
  );
});

it("SHERLO_BUILD=storybook wins", async () => {
  write("eas.json", {
    build: {
      base: { env: { FROM_BASE: "base", ORDER: "base" } },
      sherlo: { extends: "base", env: { ORDER: "profile", SHERLO_BUILD: "profile" } },
    },
  });
  const buildEnv = { FROM_CONFIG: "config", SHERLO_BUILD: "config" };
  const expected = { FROM_BASE: "base", ORDER: "profile", FROM_CONFIG: "config" };
  // What the bundler runs with.
  expect(
    buildEnvironment({
      projectRoot,
      buildEnv,
      shellEnv: { SHERLO_BUILD: "shell", ORDER: "shell", ONLY_SHELL: "yes" },
    }),
  ).toMatchObject({ ...expected, ONLY_SHELL: "yes", SHERLO_BUILD: "storybook" });
  expect(buildEnvironment({ projectRoot, buildEnv: { ORDER: "config" }, shellEnv: {} }).ORDER).toBe(
    "config",
  );

  process.env.SHERLO_BUILD = "shell";
  await buildAndroid({ env: buildEnv });
  expect(envOf("gradlew")).toMatchObject({ ...expected, SHERLO_BUILD: "storybook" });
});

it("a kept build is found again", async () => {
  const cacheDir = path.join(world.root, "cache");
  const ios = { platform: "ios" as const, cacheKey: "ios-fp-abc", cacheDir };
  write("Built.app/Frameworks/inner.bin", "inner bytes");
  write("second.apk", "apk bytes");
  expect(await liveAppBuilder.findCachedBuild(ios)).toBeNull();

  await liveAppBuilder.keepInCache({ ...ios, path: path.join(projectRoot, "Built.app") });
  await liveAppBuilder.keepInCache({
    platform: "android",
    cacheKey: "android-fp-abc",
    cacheDir,
    path: path.join(projectRoot, "second.apk"),
  });
  expect(fs.readdirSync(cacheDir).sort()).toEqual(["android-fp-abc", "ios-fp-abc"]);

  const longAgo = new Date("2020-01-01T00:00:00Z");
  fs.utimesSync(path.join(cacheDir, ios.cacheKey), longAgo, longAgo);
  const found = await liveAppBuilder.findCachedBuild(ios);
  expect(found).toBe(path.join(cacheDir, "ios-fp-abc", "Built.app"));
  expect(fs.readFileSync(path.join(found!, "Frameworks/inner.bin"), "utf8")).toBe("inner bytes");
  expect(fs.statSync(path.join(cacheDir, ios.cacheKey)).mtime.getFullYear()).toBeGreaterThan(2020);
});

it("pod install is skipped only when the pods match the configuration", async () => {
  // Sherlo is linked into Debug only: the Release build needs the install.
  installedPods("debug");
  await buildIos();
  expect(calls("pod")).toEqual(["pod install"]);

  installedPods("release");
  forgetCalls();
  expect(await buildIos()).toMatchObject({ ok: true, podInstallSkipped: true });
  expect(calls("pod")).toEqual([]);

  write("ios/Pods/Manifest.lock", "PODS: one \n");
  await buildIos();
  expect(calls("pod")).toEqual(["pod install"]);
});

it("the iOS scheme and configuration are chosen", async () => {
  const iosFolder = path.join(projectRoot, "ios");
  const chosen = (configuration?: string) =>
    iosBuildConfiguration({ iosFolder, scheme: "App", configuration });

  // What is given wins before any file is read.
  expect(chosen("Staging")).toBe("Staging");
  xcodeProject(["Debug", "release"], "Debug");
  expect(chosen()).toBe("release");
  const target = readIosAppTargetFromFiles(iosFolder, "App")!;
  expect(pickIosConfiguration(target, "RELEASE")).toEqual({ name: "release", from: "config" });
  expect(pickIosConfiguration(target, "Staging")).toBeNull();
  xcodeProject(["dev.debug"]);
  expect(chosen()).toBe("Release");
  xcodeProject(["dev.debug", "dev.release"], "dev.release");
  expect(chosen()).toBe("dev.release");
  expect(readIosAppTargetFromFiles(iosFolder)).toEqual({
    appSchemes: ["App"],
    configurations: ["dev.debug", "dev.release"],
    archiveConfiguration: "dev.release",
  });

  const pick = (schemes: string[], appSchemes: string[], named?: string) =>
    pickIosScheme({ named, schemes, appSchemes });
  expect(pick(["App", "AppTests"], ["App"])).toEqual({
    scheme: "App",
    skippedSchemes: ["AppTests"],
  });
  expect(pick([], ["App"], "AppTests")).toEqual({ scheme: "AppTests", skippedSchemes: [] });
  expect(pick(["App"], [])).toEqual({ scheme: "App", skippedSchemes: [] });
  expect(pick(["App", "Staging"], ["App", "Staging"])).toBeNull();
  expect(pick(["App", "Staging"], [])).toBeNull();

  // The build says what it picked before Xcode starts compiling.
  Object.defineProperty(process, "platform", { ...platform, value: "darwin" });
  fs.mkdirSync(path.join(iosFolder, "App.xcworkspace"));
  installedPods("dev.release");
  const started = path.join(tools, "started");
  const finish = path.join(tools, "finish");
  answers(
    ["-list", `printf '{"workspace":{"schemes":["App","AppTests"]}}'`],
    [
      "dwarf build",
      `touch "${started}"; while [ ! -f "${finish}" ]; do sleep 0.02; done
       mkdir -p "${products}/App.app"`,
    ],
  );
  const printed: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line) => {
    printed.push(String(line));
  });
  const building = buildApps({
    projectRoot,
    toBuild: [{ platform: "ios" }],
    settings: {},
    cacheDirFlag: path.join(world.root, "cache"),
    fingerprints: { android: { hash: "a".repeat(64) }, ios: { hash: "f".repeat(64) } },
    command: "build",
    storedPlatformRows: [],
  });
  await Promise.race([waitForFile(started), building]);
  const saidBeforeCompiling = printed.join("\n");
  expect(fs.existsSync(started)).toBe(true);
  fs.writeFileSync(finish, "");
  await building;
  expect(saidBeforeCompiling).toContain(
    'Building iOS with scheme "App", configuration "dev.release".',
  );
  expect(saidBeforeCompiling).toContain(
    'Picked scheme "App", the only one that builds an app. Skipped: AppTests.',
  );
  expect(calls("xcodebuild").at(-1)).toContain("-scheme App -configuration dev.release");

  // The CocoaPods schemes of the workspace are left out.
  fs.mkdirSync(path.join(iosFolder, "Pods/Pods.xcodeproj"), { recursive: true });
  const workspace = `printf '%s\\n' '{ a warning with [brackets] }' \\
    '{"workspace":{"schemes":["dev","React-Core","prod"]}}'`;
  answers(
    ["Pods/Pods.xcodeproj", `printf '{"project":{"schemes":["React-Core"]}}'`],
    ["-list -json -workspace App.xcworkspace", workspace],
  );
  expect(await liveAppBuilder.listIosSchemes(projectRoot)).toEqual(["dev", "prod"]);

  // A Pods project xcodebuild cannot list does not stop the build: its scheme files name the pods.
  answers(["Pods/Pods.xcodeproj", "exit 1"], ["-list", workspace]);
  expect(await liveAppBuilder.listIosSchemes(projectRoot)).toEqual([]);
  write("ios/App.xcodeproj/xcshareddata/xcschemes/dev.xcscheme", "");
  fs.rmSync(path.join(iosFolder, "App.xcodeproj/xcshareddata/xcschemes/App.xcscheme"));
  expect(await liveAppBuilder.listIosSchemes(projectRoot)).toEqual(["dev"]);
  write("ios/Pods/Pods.xcodeproj/xcuserdata/me.xcuserdatad/xcschemes/React-Core.xcscheme", "");
  expect(await liveAppBuilder.listIosSchemes(projectRoot)).toEqual(["dev", "prod"]);

  // With no workspace, the project's own schemes are listed.
  fs.rmSync(path.join(iosFolder, "App.xcworkspace"), { recursive: true });
  fs.rmSync(path.join(iosFolder, "Pods"), { recursive: true });
  answers(["-list -json -project App.xcodeproj", `printf '{"project":{"schemes":["App"]}}'`]);
  expect(await liveAppBuilder.listIosSchemes(projectRoot)).toEqual(["App"]);
});

it("pod install goes through bundler only when bundler can run it", async () => {
  const toolCalls = () => [...calls("bundle"), ...calls("pod ")];
  await buildIos();
  expect(toolCalls()).toEqual(["pod install"]);

  write("Gemfile", "gem 'cocoapods', '~> 1.15'\n");
  forgetCalls();
  await buildIos();
  expect(toolCalls()).toEqual(["bundle exec pod --version", "bundle exec pod install"]);

  answers([
    "bundle exec pod install",
    `printf '\\nBundler::RubyVersionMismatch: wrong Ruby\\n  at /x.rb:1\\n'; exit 18`,
  ]);
  forgetCalls();
  expect(linesOf(await buildIos())).toEqual([
    "The pod install step failed: `bundle exec pod install` exited with 18.",
    "Bundler::RubyVersionMismatch: wrong Ruby",
    "at /x.rb:1",
  ]);
  expect(calls("xcodebuild")).toEqual([]);

  // Bundler cannot run `pod`: the plain one is used, and its own error is the one named.
  answers(
    ["bundle exec", `echo 'Bundler::RubyVersionMismatch: wrong Ruby'; exit 18`],
    ["pod install", `echo '[!] CDN: trunk failed'; exit 1`],
  );
  forgetCalls();
  expect(linesOf(await buildIos())).toEqual([
    "The pod install step failed: `pod install` exited with 1.",
    "[!] CDN: trunk failed",
  ]);
  expect(toolCalls()).toEqual(["bundle exec pod --version", "pod install"]);
  expect(read(".sherlo/build-ios.log")).toContain("plain `pod install` is used");
});

it("uncommitted pod changes are warned about once", async () => {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: projectRoot, stdio: "pipe" });
  git("init", "--quiet");
  git("config", "user.name", "Anna");
  git("config", "user.email", "anna@example.com");
  const installWrites = (pod: string, cocoapods = "1.15.2") =>
    answers([
      "pod install",
      `printf 'PODS:\\n  - React (${pod})\\n\\nCOCOAPODS: ${cocoapods}\\n' > Podfile.lock`,
    ]);
  const changed = { ok: true, podFilesChanged: ["ios/Podfile.lock"] };
  const unchanged = { ok: true, podFilesChanged: [] };

  installWrites("0.77.2");
  expect(await buildIos()).toMatchObject(changed);
  expect(await buildIos()).toMatchObject(unchanged);
  // Another CocoaPods rewrote the lock: the file changed, and the app's inputs did not.
  installWrites("0.77.2", "1.17.0");
  expect(await buildIos()).toMatchObject({ ...unchanged, podInstallChangedFiles: true });
  installWrites("0.77.3", "1.17.0");
  expect(await buildIos()).toMatchObject(changed);

  // A change the last commit already holds is named by nobody.
  git("add", "ios/Podfile.lock");
  git("commit", "--quiet", "--message", "pods");
  write("ios/Podfile.lock", "PODS:\n  - React (0.1.0)\n");
  expect(await buildIos()).toMatchObject(unchanged);
});

it("a failed prebuild puts package.json back", async () => {
  const original = '{"name":"app",\n  "version":"1.0.0"}\n';
  write("package.json", original);
  const errorLine = "Error: [android.dangerous]: Path to google-services.json is not defined.";
  write(
    "prebuild.log",
    [
      ...Array.from({ length: 40 }, (_, index) => `note ${index}`),
      "error: Prebuild failed",
      errorLine,
      "npm notice done",
    ].join("\n"),
  );
  answers([
    "expo prebuild",
    `mkdir android; printf '{"scripts":{}}' > package.json; cat prebuild.log; exit 1`,
  ]);

  const failure: Error = await liveAppBuilder
    .generateNativeFolder({ platform: "android", projectRoot, env: {} })
    .then(() => {
      throw new Error("prebuild did not fail");
    })
    .catch((error) => error);
  const shown = failure.message.split("\n");
  expect(shown[0]).toBe("error: Prebuild failed");
  expect(shown).toContain(errorLine);
  expect(shown.at(-1)).toBe("`expo prebuild` failed - see .sherlo/build-android.log");
  expect(read("package.json")).toBe(original);
  expect(exists("android")).toBe(false);
});

it("the built app has updates off and the debug key", async () => {
  write("android/app/src/main/AndroidManifest.xml", "<manifest />");
  write("android/app/build.gradle", "android { }");
  await buildAndroid();
  const initScript = fs.readFileSync(calls("gradlew")[0].split(" ")[2], "utf8");
  expect(initScript).toContain("MERGED_MANIFEST");
  expect(initScript).toContain('android:value="false"');
  expect(initScript).toContain("signingConfigs.getByName('debug')");
  expect(initScript).toContain("buildType.signingConfig = debugSigning");
  expect(read("android/app/src/main/AndroidManifest.xml")).toBe("<manifest />");
  expect(read("android/app/build.gradle")).toBe("android { }");

  await buildIos();
  expect(calls("plutil")).toEqual([
    `plutil -replace EXUpdatesEnabled -bool NO ${products}/App.app/Expo.plist`,
  ]);

  fs.rmSync(products, { recursive: true });
  forgetCalls();
  answers(["dwarf build", `mkdir -p "${products}/App.app"`]);
  expect(await buildIos()).toMatchObject({ ok: true });
  expect(calls("plutil")).toEqual([]);
});

it("a stale autolinking answer is removed", async () => {
  const answer = "android/build/generated/autolinking/autolinking.json";
  write(answer, "{}");
  answers([
    "gradlew -I",
    "if [ -f build/generated/autolinking/autolinking.json ]; then echo stale answer; fi; exit 1",
  ]);
  expect(linesOf(await buildAndroid())).not.toContain("stale answer");
  expect(exists(answer)).toBe(false);
});

it("the build is asked for both architectures within the machine's memory", async () => {
  const gradleArgs = async (gigabytes: number) => {
    vi.spyOn(os, "totalmem").mockReturnValue(gigabytes * 1024 ** 3);
    forgetCalls();
    await buildAndroid();
    return calls("gradlew")[0];
  };
  const memory = (gradle: number, kotlin: number) =>
    `-Dorg.gradle.jvmargs=-Xmx${gradle}m -XX:MaxMetaspaceSize=1024m -Pkotlin.daemon.jvmargs=-Xmx${kotlin}m `;

  const onSixteen = await gradleArgs(16);
  expect(onSixteen).toContain(
    " :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 --build-cache ",
  );
  expect(onSixteen).toContain(memory(5461, 2731));
  expect(onSixteen).not.toContain("--configuration-cache");
  expect(await gradleArgs(4)).toContain(memory(2048, 1024));
  expect(await gradleArgs(64)).toContain(memory(8192, 4096));
  expect(await gradleArgs(128)).toContain(memory(8192, 4096));

  const built = await buildIos();
  expect(built).toMatchObject({ ok: true, path: path.join(products, "App.app") });
  const [build, settings] = calls("xcodebuild");
  const args =
    "xcodebuild -workspace App.xcworkspace -scheme App -configuration Release " +
    "-destination generic/platform=iOS Simulator ARCHS=arm64 CODE_SIGNING_ALLOWED=NO " +
    "COMPILATION_CACHE_ENABLE_CACHING=YES DEBUG_INFORMATION_FORMAT=dwarf";
  // No -sdk and no derived data path; the app's path is asked with the build's own arguments.
  expect(build).toBe(`${args} build`);
  expect(settings).toBe(`${args} -showBuildSettings -json`);

  answers(["dwarf build", `echo '** BUILD FAILED **'; exit 65`]);
  fs.rmSync(path.join(projectRoot, ".sherlo/build-ios.log"));
  expect(linesOf(await buildIos())).toContain("** BUILD FAILED **");
});

it("an EAS build answers its id or its log", async () => {
  const start = (on: "ios" | "android") =>
    liveAppBuilder.startEasBuild({ platform: on, profile: "sherlo", projectRoot });
  answers([
    "eas build",
    `echo '[expo-cli] Resolved environment'; printf '[\\n  { "id": "6c1f-build" }\\n]\\n'`,
  ]);
  expect(await start("android")).toEqual({ buildId: "6c1f-build" });
  expect(calls()).toEqual([
    "eas build --platform android --profile sherlo --no-wait --json --non-interactive",
  ]);
  // EAS packs the project from git, as it always does.
  expect(envOf("eas").EAS_NO_VCS).toBeUndefined();

  answers(["eas build", "exit 1"]);
  await expect(start("ios")).rejects.toThrow(
    "`eas build` could not start the ios build - see .sherlo/eas-build-ios.log",
  );
  expect(easBuildIdIn('[{ "id": "old" }]\n[debug] a line\n[{ "id": "abc-1" }]\n')).toBe("abc-1");
  expect(easBuildIdIn("Uploading\n[not json]\n")).toBeUndefined();
});

it("missing tools and own build commands are handled", async () => {
  const hasSdk = () => liveAppBuilder.hasTool("android-sdk", projectRoot);
  const sdk = path.join(projectRoot, "sdk");
  fs.mkdirSync(sdk);
  delete process.env.ANDROID_HOME;
  expect(await hasSdk()).toBe(false);
  for (const name of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) {
    process.env[name] = sdk;
    expect(await hasSdk()).toBe(true);
    process.env[name] = path.join(projectRoot, "missing");
    expect(await hasSdk()).toBe(false);
    delete process.env[name];
  }
  write("android/local.properties", `# by Android Studio\nsdk.dir=${sdk}\n`);
  expect(await hasSdk()).toBe(true);
  // Java's properties format escapes what it reserves.
  write("android/local.properties", `sdk.dir=${sdk.replace(/[:\\/]/g, "\\$&")}\n`);
  expect(await hasSdk()).toBe(true);

  const javaSays = (output: string) => {
    answers(["java -version", `echo '${output}' >&2`]);
    return liveAppBuilder.javaVersion();
  };
  delete process.env.JAVA_HOME;
  expect(await javaSays('openjdk version "17.0.2" 2022-01-18')).toBe(17);
  expect(await javaSays('java version "1.8.0_292"')).toBe(8);
  expect(await javaSays('openjdk version "21" 2023-09-19')).toBe(21);
  expect(await javaSays("Unable to locate a Java Runtime.")).toBeNull();
  process.env.JAVA_HOME = path.join(world.root, "jdk");
  fs.mkdirSync(path.join(world.root, "jdk/bin"), { recursive: true });
  fs.symlinkSync(scriptFile, path.join(world.root, "jdk/bin/java"));
  fs.rmSync(path.join(tools, "java"));
  expect(await javaSays('openjdk version "11"')).toBe(11);
  // A program that cannot start is a failed one.
  process.env.JAVA_HOME = path.join(world.root, "no-jdk");
  expect(await liveAppBuilder.javaVersion()).toBeNull();

  const hasXcode = (on: NodeJS.Platform) => {
    Object.defineProperty(process, "platform", { ...platform, value: on });
    return liveAppBuilder.hasTool("xcode", projectRoot);
  };
  answers(["xcodebuild -version", "echo Xcode 16.2"]);
  expect(await hasXcode("darwin")).toBe(true);
  forgetCalls();
  expect(await hasXcode("linux")).toBe(false);
  expect(calls()).toEqual([]);
  answers(["xcodebuild -version", "exit 1"]);
  expect(await hasXcode("darwin")).toBe(false);
  Object.defineProperty(process, "platform", platform);

  const own = (command: string) =>
    buildAndroid({ env: { FROM_CONFIG: "yes" }, custom: { command, output: "out/app.apk" } });
  expect(await own('mkdir out && printf "$FROM_CONFIG $SHERLO_BUILD" > out/app.apk')).toEqual({
    ok: true,
    path: path.join(projectRoot, "out/app.apk"),
    sizeMb: "0.00",
    seconds: expect.any(Number),
    podFilesChanged: [],
  });
  expect(read("out/app.apk")).toBe("yes storybook");
  fs.rmSync(path.join(projectRoot, "out"), { recursive: true });
  expect(await own("true")).toMatchObject({ ok: false });
  expect(linesOf(await own('echo "make: *** Error 2"; exit 2'))).toContain("make: *** Error 2");
});

it("a prebuilt Android build outlives the android folder", async () => {
  answers([
    "expo prebuild",
    `mkdir android; ln -s "${scriptFile}" android/gradlew; printf '{}' > package.json`,
  ]);
  const original = read("package.json");
  await liveAppBuilder.generateNativeFolder({
    platform: "android",
    projectRoot,
    env: { USE_NEW_ARCH: "1" },
  });
  expect(calls()).toEqual(["npx expo prebuild --platform android --no-install"]);
  expect(envOf("npx")).toMatchObject({ USE_NEW_ARCH: "1", SHERLO_BUILD: "storybook" });
  // The compile needs the folder prebuild made, so it is still there until the build ends.
  expect(exists("android/gradlew")).toBe(true);
  answers();
  const compiled = await liveAppBuilder.compile({
    platform: "android",
    projectRoot,
    env: {},
    logPath: ".sherlo/build-android.log",
  });
  expect(compiled).toMatchObject({ ok: true, path: path.join(projectRoot, APK) });
  expect(exists("android")).toBe(false);
  expect(read("package.json")).toBe(original);
  expect(read(APK)).toBe("apk bytes");

  // Takes React Native's autolinking from Expo's, which the project does not install.
  write("fingerprint.config.js", "module.exports = { useRNCoreAutolinkingFromExpo: true };");
  write("android/app/build.gradle", "android {\n  versionCode 1\n}\n");
  write("android/settings.gradle", "include ':app'\n");
  const hashes = async () => {
    const files = await liveAppBuilder.hashNativeFolderFiles({
      projectRoot,
      folders: ["android"],
    });
    return files.sort((a, b) => a.path.localeCompare(b.path));
  };
  const first = await hashes();
  expect(first.map((file) => file.path)).toEqual([
    "android/app/build.gradle",
    "android/settings.gradle",
  ]);
  write("android/app/build.gradle", "android {\n  versionCode 2\n}\n");
  expect(await hashes()).toEqual(first);
  write("android/settings.gradle", "include ':app', ':more'\n");
  expect(await hashes()).not.toEqual(first);
});

it("a long build on CI says what it is doing", async () => {
  const printed: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line) => {
    printed.push(String(line));
  });
  const started = path.join(tools, "started");
  const finish = path.join(tools, "finish");
  answers([
    "gradlew -I",
    `printf '> Task :app:preBuild\\n> Task :app:compileReleaseKotlin\\nnoise\\n'
     touch "${started}"; while [ ! -f "${finish}" ]; do sleep 0.02; done; exit 1`,
  ]);
  const minutesLater = async (ci: string) => {
    process.env.CI = ci;
    const building = buildAndroid();
    await waitForFile(started);
    await world.clock.advance(120_000);
    fs.writeFileSync(finish, "");
    await building;
    await world.clock.advance(120_000);
    fs.rmSync(started);
    fs.rmSync(finish);
    fs.rmSync(path.join(projectRoot, ".sherlo/build-android.log"));
    return printed.splice(0);
  };
  world.clock.freeze("2026-03-02T10:00:00Z");

  expect(await minutesLater("true")).toEqual([
    "Gradle, 1 min so far: > Task :app:compileReleaseKotlin",
    "Gradle, 2 min so far: > Task :app:compileReleaseKotlin",
  ]);
  expect(await minutesLater("")).toEqual([]);
});

it("pod install gets a UTF-8 locale when none is named", async () => {
  delete process.env.LANG;
  delete process.env.LC_ALL;
  await buildIos();
  expect(envOf("pod")).toMatchObject({ LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" });
  process.env.LANG = "pl_PL.UTF-8";
  await buildIos();
  expect(envOf("pod").LANG).toBe("pl_PL.UTF-8");
  expect(envOf("pod").LC_ALL).toBeUndefined();
});
