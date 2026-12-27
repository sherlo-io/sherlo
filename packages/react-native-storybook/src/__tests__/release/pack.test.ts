/**
 * The pack of the published SDK: the pin file (sherlo-core.json) names the one stored core it
 * carries, the pack fetches, checks and lays that core, and a release stamps the public key.
 *
 * Every case reads a fake package storage built from a fake core, over temporary copies of the
 * package, so none needs a token or the network.
 */
import { execFileSync } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { LAID_PATHS, packSealedCore } from "../../../scripts/packSealedCore.js";
import { pinCore } from "../../../scripts/pinCore.js";
import {
  healStampedLoaders,
  LOADERS,
  refuseTestPublicKey,
  stampForRelease,
  stampPublicKey,
  TEST_KEY_NAME,
  withPublicKeyStamped,
} from "../../../scripts/sealedCoreKey.js";
import { describeFailure, storageReaderWith } from "../../../scripts/storedCore.js";
import {
  ANDROID_ABIS,
  fakeCoreFiles,
  fakeStorage,
  fillFakeSdkPinnedTo,
  manifestOf,
  SEAM_FILE,
  seamThisSdkSpeaks,
  sha256,
} from "../__mocks__/fakeStoredCore";
import type { Manifest } from "../__mocks__/fakeStoredCore";

// packages/react-native-storybook root: this file is at src/__tests__/release/.
const SDK_ROOT = path.resolve(__dirname, "..", "..", "..");

const temporaryFolders: string[] = [];
function temporaryFolder(prefix: string): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryFolders.push(folder);
  return folder;
}

beforeEach(() => {
  vi.stubEnv("PACKAGE_TOKEN", undefined);
  vi.stubEnv("SHERLO_RELEASE_BUILD", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const folder of temporaryFolders.splice(0)) {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

/** A stand-in SDK folder pinned to the given core (see fillFakeSdkPinnedTo). */
function fakeSdkPinnedTo(core: { fingerprint: string } & Partial<Manifest>): string {
  return fillFakeSdkPinnedTo(temporaryFolder("sherlo-sdk-"), core);
}

/** The two native loaders, copied to a temporary folder so a case may stamp them freely. */
function copyOfTheLoaders(): typeof LOADERS {
  const folder = temporaryFolder("sherlo-loaders-");
  const copyOf = ({ file, derFormat }: { file: string; derFormat: string }) => {
    const copiedFile = path.join(folder, path.basename(file));
    fs.copyFileSync(file, copiedFile);
    return { file: copiedFile, derFormat };
  };
  return { ios: copyOf(LOADERS.ios), android: copyOf(LOADERS.android) };
}

function expectTheTestKeyIn(loaders: typeof LOADERS) {
  for (const { file } of Object.values(loaders)) {
    expect(fs.readFileSync(file, "utf8")).toContain(TEST_KEY_NAME);
  }
}

function aLiveKey() {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey;
}
const asPem = (key: crypto.KeyObject) => key.export({ type: "spki", format: "pem" }) as string;

/** A stored core made of `files`, its storage, and an SDK pinned to it. */
function aStoredCore(files = fakeCoreFiles(), seamHash?: string) {
  const manifest = manifestOf(files, seamHash);
  const storage = fakeStorage([{ manifest, files }]);
  return { manifest, storage, sdkRoot: fakeSdkPinnedTo(manifest) };
}

const coreFilesWithout = (filePath: string) => {
  const files = fakeCoreFiles();
  files.delete(filePath);
  return files;
};

// The release pack refuses a core typed against another seam, so an edit to the seam needs a new
// pin, and is seen here before a release.
it("the committed pin names the seam this commit's seam.ts is", () => {
  const pin = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, "sherlo-core.json"), "utf8"));

  expect(pin.seamHash).toBe(sha256(fs.readFileSync(SEAM_FILE)));
});

it("a pack refuses a bad or missing core and names what is wrong", async () => {
  const notAPin = aStoredCore();
  fs.writeFileSync(path.join(notAPin.sdkRoot, "sherlo-core.json"), '{ "fingerprint": "latest" }');
  const notStored = aStoredCore();
  fillFakeSdkPinnedTo(notStored.sdkRoot, { fingerprint: "d".repeat(64) });
  const tampered = aStoredCore();
  tampered.storage.objects.set(
    "cores/" + tampered.manifest.fingerprint + "/jniLibs/x86/libsherlocore.so",
    Buffer.from("changed"),
  );
  // The manifest is not one of the files the fingerprint is made from, so only the seam differs.
  const otherSeamHash = aStoredCore(fakeCoreFiles(), sha256("another seam"));
  const otherSeam = seamThisSdkSpeaks() + 1;
  const otherSeamHeader = aStoredCore(fakeCoreFiles(otherSeam));
  const noIosSlice = aStoredCore(
    coreFilesWithout("SherloCore.xcframework/ios-arm64/SherloCore.framework/SherloCore"),
  );
  const noAndroidAbi = aStoredCore(coreFilesWithout("jniLibs/x86/libsherlocore.so"));

  const differingPins = (["version", "runnerSha", "sourceTree", "seamHash"] as const).map(
    (field) => {
      const core = aStoredCore();
      fillFakeSdkPinnedTo(core.sdkRoot, { ...core.manifest, [field]: "not the stored " + field });
      return [
        core,
        "sherlo-core.json says " +
          field +
          " is not the stored " +
          field +
          ", but the stored core " +
          core.manifest.fingerprint +
          " says " +
          core.manifest[field],
      ] as const;
    },
  );

  const refusals: ReadonlyArray<readonly [ReturnType<typeof aStoredCore>, string]> = [
    [notAPin, "sherlo-core.json is not a pin: it names no fingerprint of 64 hex characters"],
    [notStored, "no core is stored under the fingerprint " + "d".repeat(64)],
    ...differingPins,
    [tampered, "the stored jniLibs/x86/libsherlocore.so of core " + tampered.manifest.fingerprint],
    [
      otherSeamHash,
      "this commit's src/sealedCore/seam.ts hashes to " + sha256(fs.readFileSync(SEAM_FILE)),
    ],
    [
      otherSeamHeader,
      "states the seam " +
        otherSeam +
        " in its header, but this SDK speaks the seam " +
        seamThisSdkSpeaks(),
    ],
    [
      noIosSlice,
      "core " + noIosSlice.manifest.fingerprint + " stores no SherloCore framework for ios-arm64",
    ],
    [
      noAndroidAbi,
      "core " + noAndroidAbi.manifest.fingerprint + " stores no C core library for x86",
    ],
  ];

  for (const [{ sdkRoot, storage }, refusal] of refusals) {
    await expect(
      packSealedCore({ sdkRoot, readStoredFile: storage.readStoredFile }),
    ).rejects.toThrow(refusal);
    // Nothing is laid from a core that failed a check.
    for (const { inSdk } of LAID_PATHS) {
      expect(fs.existsSync(path.join(sdkRoot, inSdk)), refusal).toBe(false);
    }
  }

  await expect(packSealedCore({ sdkRoot: aStoredCore().sdkRoot })).rejects.toThrow(
    "PACKAGE_TOKEN is not set",
  );
});

it("a network failure is tried again twice and then named, and a refusal is not retried", async () => {
  // The error Node's fetch throws when the network fails: "fetch failed", the reason in its cause.
  const reason = Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" });
  const endpointAnswer = () => new Response("https://storage.example/the-object\n");
  const objectKey = "cores/some-core/manifest.json";

  /** Reads the object over a network whose Nth fetch answers what `answer` says. */
  async function readOver(answer: (address: string, nth: number) => Response) {
    let fetches = 0;
    const readStoredFile = storageReaderWith("a-token", {
      fetchFromNetwork: async (address: string) => answer(address, ++fetches),
      pauseBetweenTriesMs: 0,
    });
    const outcome = await readStoredFile(objectKey).then(
      (bytes: Buffer | null) => bytes?.toString("utf8"),
      (error: unknown) => describeFailure(error),
    );
    return { outcome, fetches };
  }
  const answerOf = (address: string) =>
    address.includes("get-package-endpoint") ? endpointAnswer() : new Response("the stored bytes");

  // Two failed tries of the endpoint, the third answered, then the download.
  expect(
    await readOver((address, nth) => {
      if (nth <= 2) throw new TypeError("fetch failed", { cause: reason });
      return answerOf(address);
    }),
  ).toEqual({ outcome: "the stored bytes", fetches: 4 });

  expect(
    await readOver(() => {
      throw new TypeError("fetch failed", { cause: reason });
    }),
  ).toEqual({
    outcome:
      "reading " +
      objectKey +
      " from package storage failed 3 times" +
      ", because: fetch failed" +
      ", because: other side closed (UND_ERR_SOCKET)",
    fetches: 3,
  });

  // The first download's body is cut off midway: the endpoint and the download are asked again.
  expect(
    await readOver((address, nth) => {
      if (nth !== 2) return answerOf(address);
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => {
          throw new TypeError("terminated", { cause: reason });
        },
      } as unknown as Response;
    }),
  ).toEqual({ outcome: "the stored bytes", fetches: 4 });

  const refused = await readOver(() => new Response("no", { status: 500 }));
  expect(refused.outcome).toContain("the package endpoint refused " + objectKey + " (HTTP 500)");
  expect(refused.fetches).toBe(1);
});

it("a pack lays the pinned core's files and publishes them with no readable core source", async () => {
  const files = fakeCoreFiles();
  const manifest = manifestOf(files);
  const otherFiles = new Map(
    [...files.keys()].map((filePath) => [filePath, Buffer.from("other " + filePath)]),
  );
  const storage = fakeStorage([
    { manifest, files },
    { manifest: manifestOf(otherFiles), files: otherFiles },
  ]);
  const sdkRoot = fakeSdkPinnedTo(manifest);
  // A core laid by an earlier pack is replaced whole.
  const leftover = path.join(sdkRoot, "android/src/main/jniLibs/mips/libsherlocore.so");
  fs.mkdirSync(path.dirname(leftover), { recursive: true });
  fs.writeFileSync(leftover, "an older core");

  await packSealedCore({ sdkRoot, readStoredFile: storage.readStoredFile });

  const folderKey = "cores/" + manifest.fingerprint + "/";
  expect(storage.keysRead.filter((key) => !key.startsWith(folderKey))).toEqual([]);

  const jsCore = files.get("sherlo-core.js")!.toString();
  const slices = ["ios-arm64", "ios-arm64_x86_64-simulator"].map(
    (slice) => "SherloCore.xcframework/" + slice + "/SherloCore.framework/",
  );
  const laid: Array<[string, string]> = [
    ["ios/Resources/assets/sherlo-core.js", jsCore],
    ["android/src/main/assets/sherlo-core.js", jsCore],
    ...[
      "SherloCore.xcframework/Info.plist",
      ...slices.flatMap((slice) => [slice + "SherloCore", slice + "Headers/sherlo_core.h"]),
    ].map((file): [string, string] => ["ios/" + file, "fake " + file]),
    ...ANDROID_ABIS.map((abi): [string, string] => [
      "android/src/main/jniLibs/" + abi + "/libsherlocore.so",
      "fake jniLibs/" + abi + "/libsherlocore.so",
    ]),
  ];
  for (const [laidPath, content] of laid) {
    expect(fs.readFileSync(path.join(sdkRoot, laidPath), "utf8"), laidPath).toBe(content);
  }
  expect(fs.existsSync(leftover)).toBe(false);
  // The signature checks only an override core, so the SDK does not carry it.
  expect(fs.existsSync(path.join(sdkRoot, "ios/Resources/assets/sherlo-core.js.sig"))).toBe(false);

  // A publish lays the core before it packs.
  const sdkPackage = JSON.parse(fs.readFileSync(path.join(SDK_ROOT, "package.json"), "utf8"));
  expect(sdkPackage.scripts.prepack).toMatch(/^node scripts\/packSealedCore\.js &&/);

  // npm itself lists what the SDK's own manifest and ignore file publish of the laid copy. The
  // rule that keeps the compiled core's native method names under code shrinking goes with it.
  const shipped = ["package.json", ".gitignore", "android/consumer-rules.pro"];
  for (const file of shipped) {
    fs.copyFileSync(path.join(SDK_ROOT, file), path.join(sdkRoot, file));
  }
  // The core's source, checked out into the package as a build of the core leaves it.
  fs.mkdirSync(path.join(sdkRoot, "sherlo-core"));
  fs.writeFileSync(path.join(sdkRoot, "sherlo-core/core.c"), "the source of the core");
  const [packReport] = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: sdkRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  ) as [{ files: { path: string }[] }];
  const published = packReport.files.map((file) => file.path);
  expect(published).toEqual(
    expect.arrayContaining([...laid.map(([file]) => file), "android/consumer-rules.pro"]),
  );
  expect(published.filter((file) => file.includes("sherlo-core/") || file.endsWith(".c"))).toEqual(
    [],
  );

  // The pod vendors the framework and takes the compiled core's header from it, private, so an app
  // built with frameworks builds and carries one copy of it.
  const podspec = fs.readFileSync(
    path.join(SDK_ROOT, "sherlo-react-native-storybook.podspec"),
    "utf8",
  );
  expect(podspec).toContain('s.vendored_frameworks = "ios/SherloCore.xcframework"');
  expect(podspec).toContain(
    "${PODS_TARGET_SRCROOT}/ios/SherloCore.xcframework/ios-arm64/SherloCore.framework/Headers",
  );
  expect(podspec).toContain('s.public_header_files = "ios/SherloModule.h"');
  expect(podspec).toContain('s.private_header_files = "ios/CompiledCore.h"');
});

it("a release stamps the live key and refuses the test key or none, and other packs keep the test key", async () => {
  const liveKey = aLiveKey();
  const env = (publicRelease: string) => ({
    SHERLO_CORE_PUBLIC_KEY: asPem(liveKey),
    SHERLO_PUBLIC_RELEASE: publicRelease,
  });

  const released = copyOfTheLoaders();
  expect(stampForRelease(env("true"), released)).toBe(true);
  expect(() => refuseTestPublicKey(released)).not.toThrow();
  // Each platform reads the key in its own format.
  const keyIn = (file: string) =>
    fs.readFileSync(file, "utf8").match(/SHERLO_CORE_PUBLIC_KEY\s*=\s*@?"([^"]+)"/)![1];
  expect(keyIn(released.android.file)).toBe(
    liveKey.export({ type: "spki", format: "der" }).toString("base64"),
  );
  expect(keyIn(released.ios.file)).toBe(
    liveKey.export({ type: "pkcs1", format: "der" }).toString("base64"),
  );

  const testStage = copyOfTheLoaders();
  expect(stampForRelease(env("false"), testStage)).toBe(false);
  expectTheTestKeyIn(testStage);
  expect(() => stampForRelease({ SHERLO_PUBLIC_RELEASE: "true" }, testStage)).toThrow(
    /SHERLO_CORE_PUBLIC_KEY is not set/,
  );

  // A local pack goes on to the token with the test key in place, and leaves it there.
  await expect(packSealedCore()).rejects.toThrow("PACKAGE_TOKEN is not set");
  expectTheTestKeyIn(LOADERS);

  // A release pack of the repository's own loaders, which carry the test key, is refused.
  vi.stubEnv("SHERLO_RELEASE_BUILD", "true");
  await expect(packSealedCore()).rejects.toThrow(/still holds the test key/);
});

describe("a stamp never stays in the loaders", () => {
  const livePublicKey = asPem(aLiveKey());

  it("a stamped build that fails puts the test key back", async () => {
    const loaders = copyOfTheLoaders();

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

    expectTheTestKeyIn(loaders);
  });

  it("a local pack puts back a live key an earlier stamp left in a copy", () => {
    const loaders = copyOfTheLoaders();
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
        cwd: path.dirname(loaders.ios.file),
        stdio: "pipe",
      });
    git("init");
    git("add", ".");
    git("commit", "-m", "loaders");
    stampPublicKey(livePublicKey, loaders);
    expect(() => refuseTestPublicKey(loaders)).not.toThrow();

    expect(healStampedLoaders(loaders)).toHaveLength(2);

    expectTheTestKeyIn(loaders);
    expect(healStampedLoaders(loaders)).toEqual([]);
  });
});

it("the pin tool writes the pin from a stored core's manifest and refuses a core not stored", async () => {
  const files = fakeCoreFiles();
  const manifest = manifestOf(files);
  const { readStoredFile } = fakeStorage([{ manifest, files }]);
  const pinFile = path.join(temporaryFolder("sherlo-pin-"), "sherlo-core.json");

  await expect(pinCore({ fingerprint: "c".repeat(64), readStoredFile, pinFile })).rejects.toThrow(
    "no core is stored under the fingerprint " + "c".repeat(64),
  );
  expect(fs.existsSync(pinFile)).toBe(false);

  await pinCore({ fingerprint: manifest.fingerprint, readStoredFile, pinFile });

  expect(JSON.parse(fs.readFileSync(pinFile, "utf8"))).toEqual({
    version: manifest.version,
    fingerprint: manifest.fingerprint,
    runnerSha: manifest.runnerSha,
    sourceTree: manifest.sourceTree,
    seamHash: manifest.seamHash,
  });
});
