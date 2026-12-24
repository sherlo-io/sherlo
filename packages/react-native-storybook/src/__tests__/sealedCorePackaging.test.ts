/**
 * What the published SDK carries, what the repository does not, and what CI and a release check
 * around the sealed core.
 *
 * The rules that read a real pack read the packs scripts/packAsPublished.js made - the pull
 * request check runs it as a step before this suite, with PACKAGE_TOKEN, and names the folder in
 * SHERLO_SDK_PACKS. Packing fetches a core and builds the bundler plugin, so it is done once, as a
 * step, never inside the suite. In CI a run with no packs fails; elsewhere the rules that read a
 * pack are skipped, saying so.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vm from "node:vm";
import { LAID_PATHS, packSealedCore } from "../../scripts/packSealedCore.js";
import {
  fakeCoreFiles,
  fakeStorage,
  fillFakeSdkPinnedTo,
  manifestOf,
  seamThisSdkSpeaks,
} from "./__mocks__/fakeStoredCore";
import {
  healStampedLoaders,
  LOADERS,
  refuseTestPublicKey,
  stampForRelease,
  stampPublicKey,
  TEST_KEY_NAME,
  withPublicKeyStamped,
} from "../../scripts/sealedCoreKey.js";
import { namedStepsOf, workflowWithoutComments } from "./workflowSteps";

// packages/react-native-storybook root: this file is at src/__tests__/.
const SDK_ROOT = path.resolve(__dirname, "..", "..");
const REPO_ROOT = path.resolve(SDK_ROOT, "..", "..");
const WORKFLOWS_DIR = path.join(REPO_ROOT, ".github", "workflows");

const IOS_ASSET = "ios/Resources/assets/sherlo-core.js";
const ANDROID_ASSET = "android/src/main/assets/sherlo-core.js";
const XCFRAMEWORK = "ios/SherloCore.xcframework";
const XCFRAMEWORK_SLICE_NAMES = ["ios-arm64", "ios-arm64_x86_64-simulator"];
/** The binary of the dynamic framework each slice holds. */
const XCFRAMEWORK_SLICES = XCFRAMEWORK_SLICE_NAMES.map(
  (sliceName) => XCFRAMEWORK + "/" + sliceName + "/SherloCore.framework/SherloCore",
);

/** The Mach-O file type (MH_DYLIB is 6) of a thin binary, or of the first slice of a fat one. */
function machOFileType(binary: Buffer): number {
  const magicBytes = binary.readUInt32BE(0);
  const isFat = magicBytes === 0xcafebabe;
  const thinBinary = isFat ? binary.subarray(binary.readUInt32BE(16)) : binary;
  return thinBinary.readUInt32LE(12);
}
const MACH_O_DYLIB = 6;
const ANDROID_ABIS = ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"];
const ANDROID_LIBRARIES = ANDROID_ABIS.map(
  (abi) => "android/src/main/jniLibs/" + abi + "/libsherlocore.so",
);
const ANDROID_PAGE_SIZE = 16384;
const RELEASE_WORKFLOWS = ["release-sherlo-packages.yml", "release_to_dev.yml"];
const TESTING_APP_TARBALLS = [
  "testing/expo/sherlo-lib/react-native-storybook.tgz",
  "testing/react-native/sherlo-lib/react-native-storybook.tgz",
];

/** The folder of packs the pull request's pack step made (scripts/packAsPublished.js), if any. */
const PACKS_DIR = process.env.SHERLO_SDK_PACKS ?? "";
const hasThePacks = PACKS_DIR !== "";
const NO_PACKS_REASON =
  "SHERLO_SDK_PACKS names no folder of packs, so no pack is read here - make one with " +
  "`node scripts/packAsPublished.js <folder>` (it needs PACKAGE_TOKEN) and name it in SHERLO_SDK_PACKS";

/** The paths inside a tarball, without npm's `package/` folder. */
function filesInTarball(tarball: string): string[] {
  return execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((entry) => entry.replace(/^package\//, ""));
}

let npmPack: { packedFiles: string[]; unpackedPackageDir: string } | undefined;

/** The npm pack the step made - what a customer installs - unpacked once for every rule that reads it. */
function theNpmPack(): { packedFiles: string[]; unpackedPackageDir: string } {
  if (!npmPack) {
    const tarball = path.join(PACKS_DIR, "npm.tgz");
    const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-sdk-pack-"));
    execFileSync("tar", ["-xzf", tarball, "-C", temporaryDir]);
    npmPack = {
      packedFiles: filesInTarball(tarball),
      unpackedPackageDir: path.join(temporaryDir, "package"),
    };
  }
  return npmPack;
}

/**
 * On GitHub, with the package token, the packs are not optional: a check that lost its pack step
 * goes red, never skips. Without the token (a fork's pull request) no pack can be made, and a
 * Mac save has no pack step, so both skip.
 */
function packsAreRequiredButMissing(environment: NodeJS.ProcessEnv, packsExist: boolean): boolean {
  return environment.GITHUB_ACTIONS === "true" && Boolean(environment.PACKAGE_TOKEN) && !packsExist;
}

beforeAll(() => {
  if (packsAreRequiredButMissing(process.env, hasThePacks)) {
    throw new Error(`a GitHub run with no packs to read: ${NO_PACKS_REASON}`);
  }
});

/** The two native loaders, copied to a temporary folder so a test may stamp them freely. */
function copyLoadersToTemporaryFolder(): typeof LOADERS {
  const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-loaders-"));
  const copyOf = ({ file, derFormat }: { file: string; derFormat: string }) => {
    const copiedFile = path.join(temporaryDir, path.basename(file));
    fs.copyFileSync(file, copiedFile);
    return { file: copiedFile, derFormat };
  };
  return { ios: copyOf(LOADERS.ios), android: copyOf(LOADERS.android) };
}

/** The alignment of each loadable segment of an ELF shared library. */
function loadSegmentAlignments(library: Buffer): number[] {
  const is64Bit = library[4] === 2;
  const readWord = (offset: number) =>
    is64Bit ? Number(library.readBigUInt64LE(offset)) : library.readUInt32LE(offset);
  const programHeadersAt = readWord(is64Bit ? 0x20 : 0x1c);
  const programHeaderSize = library.readUInt16LE(is64Bit ? 0x36 : 0x2a);
  const programHeaderCount = library.readUInt16LE(is64Bit ? 0x38 : 0x2c);
  const LOADABLE = 1;

  const alignments: number[] = [];
  for (let index = 0; index < programHeaderCount; index++) {
    const header = programHeadersAt + index * programHeaderSize;
    if (library.readUInt32LE(header) !== LOADABLE) continue;
    alignments.push(readWord(header + (is64Bit ? 0x30 : 0x1c)));
  }
  return alignments;
}

/** What a script run with no package token printed to its error output, and that it failed. */
function failureOfPackWithoutToken(): string {
  const {
    PACKAGE_TOKEN: _packageToken,
    SHERLO_RELEASE_BUILD: _releaseFlag,
    ...environmentWithoutToken
  } = process.env;
  try {
    execFileSync("node", ["scripts/packSealedCore.js"], {
      cwd: SDK_ROOT,
      env: environmentWithoutToken,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    return (error as { stderr: string }).stderr;
  }
  throw new Error("a pack succeeded with no package token");
}

/**
 * Whether a workflow step packs the SDK: it runs the SDK's prepack, publishes with lerna (which
 * packs), packs by hand, or runs the pack step the SDK suite's packaging rules read
 * (scripts/packAsPublished.js). The suite itself packs nothing.
 */
function packsTheSdk(step: { name: string; body: string }): boolean {
  return /npm run prepack|lerna publish|\b(npm|yarn) pack\b|yarn reset|packAsPublished/.test(
    step.body,
  );
}

describe("what the published package carries", () => {
  it("skips the pack rules when no package token is present", () => {
    const forkRun = { GITHUB_ACTIONS: "true" };
    expect(packsAreRequiredButMissing(forkRun, false)).toBe(false);
  });

  it("fails on CI when the token is present but no packs were made", () => {
    const ciRun = { GITHUB_ACTIONS: "true", PACKAGE_TOKEN: "a-token" };
    expect(packsAreRequiredButMissing(ciRun, false)).toBe(true);
    expect(packsAreRequiredButMissing(ciRun, true)).toBe(false);
  });

  describe("the pinned core, from a real pack", () => {
    // Packed as a publish does, prepack and all, with no core laid beforehand: the step's npm.tgz.
    let packedFiles: string[] = [];
    let unpackedPackageDir = "";

    beforeAll(() => {
      if (!hasThePacks) {
        console.warn(NO_PACKS_REASON);
        return;
      }
      ({ packedFiles, unpackedPackageDir } = theNpmPack());
    });

    it("the published files carry the JS core as an asset for iOS and Android", (context) => {
      if (!hasThePacks) context.skip();
      expect(packedFiles).toContain(IOS_ASSET);
      expect(packedFiles).toContain(ANDROID_ASSET);

      // The carried core is the pinned one: its header names the pinned version.
      const pin = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, "sherlo-core.json"), "utf8"));
      for (const asset of [IOS_ASSET, ANDROID_ASSET]) {
        const header = fs.readFileSync(path.join(unpackedPackageDir, asset), "utf8").split("\n")[0];
        expect(header).toMatch(/^\/\/ sherlo-core \{/);
        expect(JSON.parse(header.replace("// sherlo-core ", "")).version).toBe(pin.version);
      }
    });

    it("the podspec vendors the C core xcframework", (context) => {
      const podspec = fs.readFileSync(
        path.join(SDK_ROOT, "sherlo-react-native-storybook.podspec"),
        "utf8",
      );
      expect(podspec).toContain('s.vendored_frameworks = "' + XCFRAMEWORK + '"');
      const manifest = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, "package.json"), "utf8"));
      expect(manifest.files).toContain(XCFRAMEWORK + "/**/*");

      if (!hasThePacks) {
        console.warn("the xcframework is not packed here, so its slices are not checked");
        context.skip();
      }
      for (const slice of XCFRAMEWORK_SLICES) expect(packedFiles).toContain(slice);
    });

    it("every slice of the C core xcframework holds a dynamic SherloCore framework", (context) => {
      if (!hasThePacks) context.skip();
      // Both slices are named SherloCore.framework in the xcframework's Info.plist.
      const infoPlist = fs.readFileSync(
        path.join(unpackedPackageDir, XCFRAMEWORK, "Info.plist"),
        "utf8",
      );
      const libraryPathPattern = /<key>LibraryPath<\/key>\s*<string>([^<]+)<\/string>/g;
      const libraryPaths = [...infoPlist.matchAll(libraryPathPattern)].map((match) => match[1]);
      expect(libraryPaths).toEqual(["SherloCore.framework", "SherloCore.framework"]);

      // And each slice's binary is a dynamic library, not a static archive.
      for (const slice of XCFRAMEWORK_SLICES) {
        const binary = fs.readFileSync(path.join(unpackedPackageDir, slice));
        expect(machOFileType(binary), slice).toBe(MACH_O_DYLIB);
      }
    });

    it("a yarn pack carries the C core xcframework too", (context) => {
      if (!hasThePacks) context.skip();
      // The same package packed by the repository's own yarn: the step's yarn.tgz.
      const yarnPackedFiles = filesInTarball(path.join(PACKS_DIR, "yarn.tgz"));

      for (const slice of XCFRAMEWORK_SLICES) expect(yarnPackedFiles).toContain(slice);
      for (const sliceName of XCFRAMEWORK_SLICE_NAMES) {
        expect(yarnPackedFiles).toContain(
          XCFRAMEWORK + "/" + sliceName + "/SherloCore.framework/Headers/sherlo_core.h",
        );
      }
    });

    it("the published files carry a C core library for every Android ABI", (context) => {
      if (!hasThePacks) context.skip();
      // The rule that keeps CompiledCore's native method names under R8 ships with them.
      expect(packedFiles).toContain("android/consumer-rules.pro");
      for (const library of ANDROID_LIBRARIES) {
        expect(packedFiles).toContain(library);
        // 16 KB page aligned: every loadable segment.
        const libraryBytes = fs.readFileSync(path.join(unpackedPackageDir, library));
        const alignments = loadSegmentAlignments(libraryBytes);
        expect(alignments.length, library).toBeGreaterThan(0);
        for (const alignment of alignments) expect(alignment, library).toBe(ANDROID_PAGE_SIZE);
      }
    });

    it("the published files carry no readable source of either core", (context) => {
      if (!hasThePacks) context.skip();
      // No folder of either core's source, and no C source anywhere.
      expect(packedFiles.filter((file) => file.includes("sherlo-core/"))).toEqual([]);
      expect(packedFiles.filter((file) => /\.c$/.test(file))).toEqual([]);
      // The JS core is one scrambled file: its header, then code on few, long lines.
      const jsCore = fs.readFileSync(path.join(unpackedPackageDir, IOS_ASSET), "utf8");
      const codeLines = jsCore
        .split("\n")
        .slice(1)
        .filter((line) => line.trim() !== "");
      expect(codeLines.length).toBeLessThan(20);
    });
  });

  it("the published bundler plugin is a minified bundle that requires no file of its own source", (context) => {
    if (!hasThePacks) context.skip();
    const { unpackedPackageDir, packedFiles: packedFilePaths } = theNpmPack();

    const readableMetroSources = packedFilePaths.filter(
      (filePath) => filePath.startsWith("metro/") && filePath.endsWith(".js"),
    );
    expect(readableMetroSources).toEqual([]);

    for (const bundleName of ["withStorybook.js", "polyfill.js", "mockSpecifierTransformer.js"]) {
      expect(packedFilePaths).toContain("dist-metro/" + bundleName);
      const bundleSource = fs.readFileSync(
        path.join(unpackedPackageDir, "dist-metro", bundleName),
        "utf8",
      );
      // minified: a readable source line is far shorter than a bundle's longest line
      const longestLineLength = Math.max(...bundleSource.split("\n").map((line) => line.length));
      expect(longestLineLength).toBeGreaterThan(1000);
    }

    // requires no file of its own source: no relative require is left in the bundle
    const withStorybookSource = fs.readFileSync(
      path.join(unpackedPackageDir, "dist-metro", "withStorybook.js"),
      "utf8",
    );
    expect(withStorybookSource).not.toMatch(/require\(["']\.\.?\//);

    // the generator's path is still resolved at run time to a real file, not bundled into a number
    // (a bundler turns a literal require.resolve of an external package into a module id)
    expect(withStorybookSource).toMatch(
      /createRequire\(__filename\)\.resolve\(["']@storybook\/react-native\/scripts\/generate["']\)/,
    );
    expect(withStorybookSource).not.toMatch(/[=]\d+;var \w+="var generateModule/);

    const exportsMap = JSON.parse(
      fs.readFileSync(path.join(unpackedPackageDir, "package.json"), "utf8"),
    ).exports;
    for (const entryName of ["./metro/withStorybook", "./metro/polyfill"]) {
      expect(fs.existsSync(path.join(unpackedPackageDir, exportsMap[entryName].default))).toBe(
        true,
      );
    }
  });

  it("the published Xcode project reader loads with plain Node from the package root, where the linking config finds it", (context) => {
    if (!hasThePacks) context.skip();
    const { unpackedPackageDir, packedFiles } = theNpmPack();

    expect(packedFiles).toContain("dist-metro/xcodeProject.js");
    const { readNativeTargets } = require(
      path.join(unpackedPackageDir, "dist-metro", "xcodeProject.js"),
    );
    expect(readNativeTargets("")).toEqual([]);
  });

  it("the published build setting parser loads with plain Node from the package root", (context) => {
    if (!hasThePacks) context.skip();
    const { unpackedPackageDir, packedFiles } = theNpmPack();

    expect(packedFiles).toContain("dist-metro/sherloBuild.js");
    const { readSherloBuild, whatThisBuildCarries } = require(
      path.join(unpackedPackageDir, "dist-metro", "sherloBuild.js"),
    );
    expect(readSherloBuild({ SHERLO_BUILD: "off" })).toBe("off");
    expect(whatThisBuildCarries({}, true, undefined).sherloBuild).toBe("off");

    // The stand-in a build without Sherlo resolves the SDK to is published and named in the
    // exports map, so a project's resolver can reach it by its package path.
    const exportsMap = JSON.parse(
      fs.readFileSync(path.join(unpackedPackageDir, "package.json"), "utf8"),
    ).exports;
    expect(exportsMap["./dist/offStandIn.js"]).toBe("./dist/offStandIn.js");
  });

  it("the published line loads with plain Node from the package root, with its types and the seam's", (context) => {
    if (!hasThePacks) context.skip();
    const { unpackedPackageDir, packedFiles } = theNpmPack();

    const exportsMap = JSON.parse(
      fs.readFileSync(path.join(unpackedPackageDir, "package.json"), "utf8"),
    ).exports;
    const { attach, PROTOCOL_VERSION } = require(
      path.join(unpackedPackageDir, exportsMap["./metro/sherloLine"].require),
    );
    expect(typeof attach).toBe("function");
    expect(PROTOCOL_VERSION).toBe(1);

    // The types import the message shapes from the seam, which is published beside them.
    expect(packedFiles).toContain("metro/sherloLine.d.ts");
    expect(packedFiles).toContain("src/sealedCore/seam.ts");
  });

  it("the published polyfill runs as a plain script, with no module or require around it", (context) => {
    if (!hasThePacks) context.skip();
    const { unpackedPackageDir } = theNpmPack();
    const polyfillSource = fs.readFileSync(
      path.join(unpackedPackageDir, "dist-metro", "polyfill.js"),
      "utf8",
    );

    expect(polyfillSource).not.toContain("module.exports");
    expect(polyfillSource).not.toContain("__nccwpck_require__");

    // Metro pastes the polyfill into the app bundle as a bare script: the context has the global
    // object and none of module, exports or require.
    const bareScriptContext: Record<string, unknown> = {};
    bareScriptContext.globalThis = bareScriptContext;
    bareScriptContext.global = bareScriptContext;
    expect(() => vm.runInNewContext(polyfillSource, bareScriptContext)).not.toThrow();
  });

  it("no built sealed part is committed", () => {
    const laidParts = [
      "packages/react-native-storybook/" + IOS_ASSET,
      "packages/react-native-storybook/" + ANDROID_ASSET,
      "packages/react-native-storybook/" + XCFRAMEWORK,
      ...ANDROID_LIBRARIES.map((library) => "packages/react-native-storybook/" + library),
    ];

    for (const laidPart of laidParts) {
      // Nothing of the laid core is tracked...
      const tracked = execFileSync("git", ["ls-files", laidPart], {
        cwd: REPO_ROOT,
        encoding: "utf8",
      });
      expect(tracked.trim()).toBe("");

      // ...and git ignores it, so a core laid by a pack cannot be committed by accident.
      const ignored = execFileSync("git", ["check-ignore", laidPart], {
        cwd: REPO_ROOT,
        encoding: "utf8",
      });
      expect(ignored.trim()).toBe(laidPart);
    }
  });

  it("a pinned core whose header states another seam than the SDK speaks is refused at packing", async () => {
    const otherSeam = seamThisSdkSpeaks() + 1;
    const files = fakeCoreFiles(otherSeam);
    const manifest = manifestOf(files);
    const { readStoredFile } = fakeStorage([{ manifest, files }]);
    const sdkRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-sdk-"));
    try {
      fillFakeSdkPinnedTo(sdkRoot, manifest);

      await expect(packSealedCore({ sdkRoot, readStoredFile })).rejects.toThrow(
        "states the seam " +
          otherSeam +
          " in its header, but this SDK speaks the seam " +
          seamThisSdkSpeaks(),
      );
      for (const { inSdk } of LAID_PATHS) {
        expect(fs.existsSync(path.join(sdkRoot, inSdk))).toBe(false);
      }
    } finally {
      fs.rmSync(sdkRoot, { recursive: true, force: true });
    }
  });

  it("a release build refuses the test public key", () => {
    // The repository's own loaders carry the test key, so a release pack stops before it fetches.
    const releasePack = () =>
      execFileSync("node", ["scripts/packSealedCore.js"], {
        cwd: SDK_ROOT,
        encoding: "utf8",
        stdio: "pipe",
        env: { ...process.env, SHERLO_RELEASE_BUILD: "true" },
      });
    expect(releasePack).toThrow(/still holds the test key/);

    // Stamped with a real-looking key, the same loaders pass the guard, each in its own format.
    const { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const stampedLoaders = copyLoadersToTemporaryFolder();
    try {
      stampPublicKey(publicKey.export({ type: "spki", format: "pem" }) as string, stampedLoaders);
      expect(() => refuseTestPublicKey(stampedLoaders)).not.toThrow();
      const readKey = (file: string) =>
        fs.readFileSync(file, "utf8").match(/SHERLO_CORE_PUBLIC_KEY\s*=\s*@?"([^"]+)"/)![1];
      expect(readKey(stampedLoaders.android.file)).toBe(
        publicKey.export({ type: "spki", format: "der" }).toString("base64"),
      );
      expect(readKey(stampedLoaders.ios.file)).toBe(
        publicKey.export({ type: "pkcs1", format: "der" }).toString("base64"),
      );
    } finally {
      fs.rmSync(path.dirname(stampedLoaders.ios.file), { recursive: true, force: true });
    }
  });

  it("a local pack keeps the test key", () => {
    // Without SHERLO_RELEASE_BUILD the pack lets the test key through: with no token it stops at
    // the token, never at the key, and leaves the loaders as they were.
    expect(failureOfPackWithoutToken()).not.toContain("test key");
    for (const { file } of Object.values(LOADERS)) {
      expect(fs.readFileSync(file, "utf8")).toContain(TEST_KEY_NAME);
    }
  });

  describe("a stamp never stays in the loaders", () => {
    const livePublicKey = crypto
      .generateKeyPairSync("rsa", { modulusLength: 2048 })
      .publicKey.export({ type: "spki", format: "pem" }) as string;

    it("a stamped build that fails puts the test key back", async () => {
      const loaders = copyLoadersToTemporaryFolder();
      try {
        await expect(
          withPublicKeyStamped(
            livePublicKey,
            () => {
              expect(() => refuseTestPublicKey(loaders)).not.toThrow();
              throw new Error("the pack failed");
            },
            loaders,
          ),
        ).rejects.toThrow("the pack failed");
        for (const { file } of Object.values(loaders)) {
          expect(fs.readFileSync(file, "utf8")).toContain(TEST_KEY_NAME);
        }
      } finally {
        fs.rmSync(path.dirname(loaders.ios.file), { recursive: true, force: true });
      }
    });

    it("a local pack puts back a live key an earlier stamp left in a copy", () => {
      const loaders = copyLoadersToTemporaryFolder();
      const folder = path.dirname(loaders.ios.file);
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
          cwd: folder,
          stdio: "pipe",
        });
      try {
        git("init");
        git("add", ".");
        git("commit", "-m", "loaders");
        stampPublicKey(livePublicKey, loaders);
        expect(() => refuseTestPublicKey(loaders)).not.toThrow();

        expect(healStampedLoaders(loaders)).toHaveLength(2);
        for (const { file } of Object.values(loaders)) {
          expect(fs.readFileSync(file, "utf8")).toContain(TEST_KEY_NAME);
        }
        expect(healStampedLoaders(loaders)).toEqual([]);
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    });
  });

  describe("which publish is stamped with the live key", () => {
    const livePublicKey = crypto
      .generateKeyPairSync("rsa", { modulusLength: 2048 })
      .publicKey.export({ type: "spki", format: "pem" }) as string;
    const withLoaders = (run: (loaders: typeof LOADERS) => void) => {
      const loaders = copyLoadersToTemporaryFolder();
      try {
        run(loaders);
      } finally {
        fs.rmSync(path.dirname(loaders.ios.file), { recursive: true, force: true });
      }
    };

    it("a test-stage package keeps the test key", () => {
      withLoaders((loaders) => {
        const env = { SHERLO_CORE_PUBLIC_KEY: livePublicKey, SHERLO_PUBLIC_RELEASE: "false" };
        expect(stampForRelease(env, loaders)).toBe(false);
        expect(() => refuseTestPublicKey(loaders)).toThrow(/still holds the test key/);
        for (const { file } of Object.values(loaders)) {
          expect(fs.readFileSync(file, "utf8")).toContain(TEST_KEY_NAME);
        }
      });
    });

    it("a public release is stamped with the live key", () => {
      withLoaders((loaders) => {
        const env = { SHERLO_CORE_PUBLIC_KEY: livePublicKey, SHERLO_PUBLIC_RELEASE: "true" };
        expect(stampForRelease(env, loaders)).toBe(true);
        expect(() => refuseTestPublicKey(loaders)).not.toThrow();
      });
    });

    it("stamping refuses a missing live key", () => {
      withLoaders((loaders) => {
        expect(() => stampForRelease({ SHERLO_PUBLIC_RELEASE: "true" }, loaders)).toThrow(
          /SHERLO_CORE_PUBLIC_KEY is not set/,
        );
      });
    });

    it("an alpha release is stamped with the live key like a public one", () => {
      const steps = namedStepsOf("release-sherlo-packages.yml");
      const stampStep = steps.find(
        (step) => step.name === "Stamp Sherlo's public key into the native loaders",
      );
      expect(stampStep!.body).toMatch(/SHERLO_PUBLIC_RELEASE: ['"]true['"]/);
      expect(stampStep!.body).not.toContain("IS_ALPHA");
      const keyCheck = steps.find((step) => step.name === "Check Sherlo's public key is set");
      expect(keyCheck!.body).not.toContain("IS_ALPHA");
    });
  });

  it("the podspec keeps the compiled core's header private", () => {
    // CompiledCore.h imports sherlo_core.h, which only the pod's own build can find; a public
    // header would reach the umbrella header of an app built with frameworks and break its build.
    const podspec = fs.readFileSync(
      path.join(SDK_ROOT, "sherlo-react-native-storybook.podspec"),
      "utf8",
    );
    expect(podspec).toContain('s.private_header_files = "ios/CompiledCore.h"');
  });

  it("the podspec takes the C core's header from the framework, so a static use_frameworks build carries one copy of it", () => {
    // Left to CocoaPods, a static use_frameworks! build copies every slice's sherlo_core.h into the
    // pod's Headers and stops on "Multiple commands produce .../sherlo_core.h".
    const podspec = fs.readFileSync(
      path.join(SDK_ROOT, "sherlo-react-native-storybook.podspec"),
      "utf8",
    );
    expect(podspec).toContain(
      "${PODS_TARGET_SRCROOT}/" + XCFRAMEWORK + "/ios-arm64/SherloCore.framework/Headers",
    );
    expect(podspec).toContain('s.public_header_files = "ios/SherloModule.h"');
  });

  it("the sherlo repository tracks no source of either core", () => {
    const trackedFiles = execFileSync("git", ["ls-files"], { cwd: REPO_ROOT, encoding: "utf8" })
      .trim()
      .split("\n");

    expect(trackedFiles.filter((file) => file.startsWith("packages/sherlo-core/"))).toEqual([]);
    // The C core's source is C, and its header is sherlo_core.h: neither is tracked anywhere.
    expect(trackedFiles.filter((file) => /\.c$/.test(file))).toEqual([]);
    expect(trackedFiles.filter((file) => path.basename(file) === "sherlo_core.h")).toEqual([]);
    // And no workspace is left for one.
    expect(fs.readFileSync(path.join(REPO_ROOT, "yarn.lock"), "utf8")).not.toContain(
      "@sherlo/core@workspace",
    );
  });

  it("every testing app's committed SDK tarball carries the JS core and the C core", () => {
    for (const tarball of TESTING_APP_TARBALLS) {
      const carriedFiles = filesInTarball(path.join(REPO_ROOT, tarball));
      for (const corePart of [
        IOS_ASSET,
        ANDROID_ASSET,
        ...XCFRAMEWORK_SLICES,
        ...ANDROID_LIBRARIES,
      ]) {
        expect(carriedFiles, tarball).toContain(corePart);
      }
    }
  });
});

describe("what CI and a release check", () => {
  it("the release to dev packs the SDK before it renames the package", () => {
    const workflowFile = "release_to_dev.yml";
    const publishStep = namedStepsOf(workflowFile).find(
      (step) => step.name === "Prepare and publish to GitHub Packages",
    );
    expect(publishStep, workflowFile).toBeDefined();
    const stepBody = publishStep!.body;

    const prepackPosition = stepBody.indexOf(
      "(cd packages/react-native-storybook && npm run prepack)",
    );
    const renamePosition = stepBody.indexOf("sdk.name = '@sherlo-io/react-native-storybook'");
    expect(prepackPosition, workflowFile).toBeGreaterThanOrEqual(0);
    expect(renamePosition, workflowFile).toBeGreaterThanOrEqual(0);
    expect(prepackPosition, workflowFile).toBeLessThan(renamePosition);

    // The publish must not run prepack again, now under the new name.
    expect(stepBody, workflowFile).toMatch(
      /cd \.\.\/react-native-storybook && npm publish --ignore-scripts /,
    );
  });

  it("the release to dev publishes the SDK and the CLI it depends on under one version", () => {
    const publishStep = namedStepsOf("release_to_dev.yml").find(
      (step) => step.name === "Prepare and publish to GitHub Packages",
    );
    expect(publishStep).toBeDefined();
    const publishBody = publishStep!.body;

    expect(publishBody).toContain("cli.version = '${DEV_VERSION}'");
    expect(publishBody).toContain("sdk.version = '${DEV_VERSION}'");
    expect(publishBody).toMatch(/npm publish --tag "\$STAGE"/);
    expect(publishBody).toMatch(/npm publish --ignore-scripts --tag "\$STAGE"/);
  });

  it("there is no release to test", () => {
    expect(fs.existsSync(path.join(WORKFLOWS_DIR, "release_to_test.yml"))).toBe(false);
  });

  it("a release with no signing key stops before it commits anything", () => {
    const steps = namedStepsOf("release-sherlo-packages.yml");
    const positionOf = (stepName: string) => {
      const position = steps.findIndex((step) => step.name === stepName);
      expect(position, stepName).toBeGreaterThanOrEqual(0);
      return position;
    };
    const keyCheckPosition = steps.findIndex(
      (step) =>
        step.body.includes("vars.SHERLO_CORE_PUBLIC_KEY") &&
        step.body.includes("exit 1") &&
        !step.body.includes("sealedCoreKey.js stamp"),
    );
    expect(keyCheckPosition).toBeGreaterThanOrEqual(0);

    // Before anything is installed or committed...
    expect(keyCheckPosition).toBeLessThan(positionOf("Install dependencies"));
    expect(keyCheckPosition).toBeLessThan(positionOf("Commit and push version updates"));
    // ...while the real key is still stamped only after the commit, and restored after the publish.
    const stampPosition = positionOf("Stamp Sherlo's public key into the native loaders");
    expect(stampPosition).toBeGreaterThan(positionOf("Commit and push version updates"));
    expect(positionOf("Restore the native loaders to the test key")).toBeGreaterThan(
      positionOf("Publish to npm"),
    );
  });

  it("every workflow step that packs the SDK has the package token", () => {
    const packingSteps = fs
      .readdirSync(WORKFLOWS_DIR)
      .filter((file) => file.endsWith(".yml"))
      .flatMap((workflowFile) =>
        namedStepsOf(workflowFile)
          .filter(packsTheSdk)
          .map((step) => ({ workflowFile, stepName: step.name, body: step.body })),
      );

    // The release and the packaging check on a pull request and by hand.
    const workflowsThatPack = new Set(packingSteps.map(({ workflowFile }) => workflowFile));
    expect([...workflowsThatPack].sort()).toEqual(
      [...RELEASE_WORKFLOWS, "pr_checks.yml", "manual_tests.yml"].sort(),
    );
    const stepsWithoutToken = packingSteps
      // The secret itself, or - in a step both packages' jobs share - the secret for the SDK's.
      .filter(
        ({ body }) => !/PACKAGE_TOKEN: \$\{\{[^}]*\bsecrets\.PACKAGE_TOKEN\b[^}]*\}\}/.test(body),
      )
      .map(({ workflowFile, stepName }) => workflowFile + ": " + stepName);
    expect(stepsWithoutToken).toEqual([]);
  });

  it("the SDK pack step runs only when the package token is present", () => {
    const workflow = workflowWithoutComments("pr_checks.yml");
    const packStep = namedStepsOf("pr_checks.yml").find(packsTheSdk);
    expect(packStep).toBeDefined();
    expect(packStep!.body).toMatch(/if: .*env\.HAS_PACKAGE_TOKEN == 'true'/);
    expect(packStep!.body).not.toContain("head.repo");
    expect(workflow).toMatch(/HAS_PACKAGE_TOKEN: \$\{\{ secrets\.PACKAGE_TOKEN != '' \}\}/);
    const packsFolderLine = workflow.split("\n").find((line) => line.includes("SHERLO_SDK_PACKS:"));
    expect(packsFolderLine).toContain("env.HAS_PACKAGE_TOKEN == 'true'");
    expect(packsFolderLine).not.toContain("head.repo");
  });

  it("no release workflow builds or signs a core", () => {
    for (const workflowFile of RELEASE_WORKFLOWS) {
      const workflow = workflowWithoutComments(workflowFile);
      // No core build: no core source, build script or native toolchain.
      expect(workflow, workflowFile).not.toMatch(
        /sherlo-core\/|native\/build|xcodebuild|cmake|clang/i,
      );
      // No signing: no core signing key, and no signature made.
      expect(workflow, workflowFile).not.toMatch(
        /CORE_SIGNING|SIGNING_KEY|openssl[^\n]*-sign|\.sig\b/,
      );
    }
  });

  it("no release workflow sets up the Android NDK", () => {
    for (const workflowFile of RELEASE_WORKFLOWS) {
      expect(workflowWithoutComments(workflowFile), workflowFile).not.toMatch(/ndk/i);
    }
  });

  it("no pull request job builds, tests or type-checks a core", () => {
    const workflow = workflowWithoutComments("pr_checks.yml");
    // One job per package (the CLI and the SDK), then the final check.
    const jobs = workflow.slice(workflow.search(/^jobs:\s*$/m));
    expect([...jobs.matchAll(/^ {2}(\S+):\s*$/gm)].map((match) => match[1])).toEqual([
      "package-checks",
      "checks",
    ]);
    expect([...workflow.matchAll(/^\s+- name: (\S+)\s*$/gm)].map((match) => match[1])).toEqual(
      expect.arrayContaining(["cli", "react-native-storybook"]),
    );
    expect(workflow).not.toMatch(/sherlo-core|@sherlo\/core|ndk/i);
  });
});

describe("the native side starts capture from a launch argument", () => {
  it("the packed SDK keeps ios/SherloCore.xcframework", () => {
    // Outside CI no pack is made, so npm itself packs the SDK's own manifest and ignore file over
    // an xcframework laid as a stored core lays it, file for file. A file list, ignore rule or
    // glob that drops any part of it fails here, on every machine, not only in a pull request.
    const sdkCopy = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-sdk-files-"));
    for (const file of ["package.json", ".gitignore"]) {
      fs.copyFileSync(path.join(SDK_ROOT, file), path.join(sdkCopy, file));
    }
    const frameworkFiles = [
      XCFRAMEWORK + "/Info.plist",
      ...XCFRAMEWORK_SLICE_NAMES.flatMap((sliceName) =>
        ["Headers/sherlo_core.h", "Info.plist", "SherloCore"].map(
          (file) => XCFRAMEWORK + "/" + sliceName + "/SherloCore.framework/" + file,
        ),
      ),
    ];
    for (const file of frameworkFiles) {
      fs.mkdirSync(path.dirname(path.join(sdkCopy, file)), { recursive: true });
      fs.writeFileSync(path.join(sdkCopy, file), "a laid core part");
    }

    const [packReport] = JSON.parse(
      execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
        cwd: sdkCopy,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    ) as [{ files: { path: string }[] }];
    const packedFiles = packReport.files.map((file) => file.path);
    fs.rmSync(sdkCopy, { recursive: true, force: true });

    for (const file of frameworkFiles) expect(packedFiles, file).toContain(file);
  });
});
