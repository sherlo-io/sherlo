/**
 * `sherlo test` and `sherlo build` build the app on this machine (../buildApps): the machine checks,
 * the local build cache, `expo prebuild`, the order of the builds and a failed one - over a fake
 * app builder seam, so nothing here compiles, and every answer the machine could give is the
 * test's own.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Platform } from '@sherlo/api-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureTranscript } from '../../../../seams/transcriptSink';
import { type AppBuilder, installAppBuilder } from '../../../../seams/appBuilder';
import { installBundler, posedBundler, type PosedBundle } from '../../../../seams/bundler';
import { installNativeBuild, type NativeBuild } from '../../../../seams/nativeBuild';
import type { BaseFingerprints } from '../../../../helpers/fingerprint';
import uploadOrReuseBuildsAndRunTests, {
  type PushEffects,
} from '../../uploadOrReuseBuildsAndRunTests';
import { cacheKeyOf } from '../appBuildCacheKeys';
import { buildApps, type PlatformToBuild } from '../buildApps';
import { type BuildSettings, buildSettingsDigest } from '../../../../helpers/buildSettings';
import { localBuildCacheFolder, makeProjectSherloFolder } from '../../../../seams/cacheFolder';

const FINGERPRINT = 'a067c443815d678ab7dbd35a9e4e3b62ff6ec2b7eb803af2e09255c94198cc5d';

/** A Mac with every tool, an iOS workspace with one scheme, and nothing in the cache. */
function fakeBuilder(answers: Partial<AppBuilder> = {}) {
  const builder = {
    hostSystem: vi.fn(() => 'macos' as const),
    hasTool: vi.fn(async () => true),
    javaVersion: vi.fn(async () => 17),
    listIosSchemes: vi.fn(async () => ['Storefront']),
    readIosAppTarget: vi.fn(async () => null),
    listAndroidFlavorTasks: vi.fn(async () => []),
    findCachedBuild: vi.fn<AppBuilder['findCachedBuild']>(async () => null),
    keepInCache: vi.fn(async () => undefined),
    generateNativeFolder: vi.fn(async () => undefined),
    compile: vi.fn(async ({ platform }: { platform: Platform }) => ({
      ok: true as const,
      path: `/built/${platform}`,
      sizeMb: '53.90',
      seconds: 88,
      podFilesChanged: [],
    })),
    hasEasProgram: vi.fn(async () => true),
    startEasBuild: vi.fn(async () => {
      throw new Error('no EAS build here');
    }),
    easUploadRoot: vi.fn((projectRoot: string) => projectRoot),
    readEasUploadFile: vi.fn(() => undefined),
    hashNativeFolderFiles: vi.fn(async () => []),
    // A test's own answers are spied on too, so it can ask what was called.
    ...Object.fromEntries(Object.entries(answers).map(([name, answer]) => [name, vi.fn(answer)])),
  };
  uninstallBuilder = installAppBuilder(builder as AppBuilder);
  return builder;
}

let uninstallBuilder: () => void = () => undefined;
let uninstallNativeBuild: () => void = () => undefined;
let uninstallBundler: () => void = () => undefined;
let uninstallNoFingerprint: () => void = () => undefined;
let projectRoot: string;

beforeEach(() => {
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-build-apps-'));
  // A build can fingerprint the tree it left; unless a test answers that, it finds no fingerprint.
  const computeFingerprint = async () => ({ android: { hash: null }, ios: { hash: null } });
  uninstallNoFingerprint = installNativeBuild({ computeFingerprint } as unknown as NativeBuild);
  vi.spyOn(process, 'exit').mockImplementation((code?: number | string | null) => {
    throw new Error(`process.exit(${code})`);
  });
});

afterEach(() => {
  uninstallBuilder();
  uninstallNativeBuild();
  uninstallNativeBuild = () => undefined;
  uninstallBundler();
  uninstallBundler = () => undefined;
  uninstallNoFingerprint();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

function build({
  toBuild,
  settings = {},
  command = 'test',
  cacheDirFlag,
  fingerprints = { android: { hash: FINGERPRINT }, ios: { hash: FINGERPRINT } },
}: {
  toBuild: PlatformToBuild[];
  settings?: BuildSettings;
  command?: 'test' | 'build';
  cacheDirFlag?: string;
  fingerprints?: BaseFingerprints;
}) {
  return buildApps({
    projectRoot,
    toBuild,
    settings,
    fingerprints,
    command,
    storedPlatformRows: [],
    ...(cacheDirFlag ? { cacheDirFlag } : {}),
  });
}

const ANDROID: PlatformToBuild[] = [{ platform: 'android' }];
const IOS: PlatformToBuild[] = [{ platform: 'ios' }];
const BOTH: PlatformToBuild[] = [{ platform: 'android' }, { platform: 'ios' }];

/** What the fingerprint answers when it cannot be computed on either platform. */
const NO_FINGERPRINT: BaseFingerprints = {
  android: { hash: null, debugMessage: '@expo/fingerprint returned an empty hash' },
  ios: { hash: null, debugMessage: '@expo/fingerprint returned an empty hash' },
};

describe('sherlo test builds the app on this machine', () => {
  it('refuses iOS on a machine that is not a Mac, naming --platform android here and --platform ios on a Mac', async () => {
    const builder = fakeBuilder({ hostSystem: () => 'linux' });

    await expect(build({ toBuild: IOS })).rejects.toThrow(
      /iOS builds need macOS[\s\S]*`npx sherlo test --platform android` here and `npx sherlo test --platform ios` on a Mac/
    );
    expect(builder.compile).not.toHaveBeenCalled();
  });

  it('refuses iOS when Xcode is not found, naming xcode-select', async () => {
    const builder = fakeBuilder({ hasTool: async (tool) => tool !== 'xcode' });

    await expect(build({ toBuild: IOS })).rejects.toThrow(
      /Xcode was not found[\s\S]*sudo xcode-select -s \/Applications\/Xcode\.app/
    );
    expect(builder.compile).not.toHaveBeenCalled();
  });

  it('refuses a workspace with several iOS schemes and none named, listing them and the config line that names one', async () => {
    fakeBuilder({ listIosSchemes: async () => ['Storefront', 'StorefrontStaging'] });

    await expect(build({ toBuild: IOS })).rejects.toThrow(
      /the workspace has Storefront and StorefrontStaging\.\nName one in sherlo\.config\.json: "build": \{ "ios": \{ "scheme": "Storefront" \} \}/
    );
  });

  it("the app's own scheme is built, never a pod's", async () => {
    const target = {
      appSchemes: ['Storefront', 'StorefrontStaging'],
      configurations: ['Debug', 'Release'],
      archiveConfiguration: 'Release',
    };
    // A pod scheme that sorts first is no scheme the refusal offers as an example.
    fakeBuilder({
      listIosSchemes: async () => ['amplitude-plugin', 'Storefront', 'StorefrontStaging'],
      readIosAppTarget: async () => target,
    });
    await expect(build({ toBuild: IOS })).rejects.toThrow(
      /"build": \{ "ios": \{ "scheme": "Storefront" \} \}/
    );

    // With one app scheme among them, that one is built.
    const builder = fakeBuilder({
      listIosSchemes: async () => ['amplitude-plugin', 'Storefront'],
      readIosAppTarget: async () => ({ ...target, appSchemes: ['Storefront'] }),
    });
    await build({ toBuild: IOS });
    expect(builder.compile).toHaveBeenCalledWith(
      expect.objectContaining({ ios: expect.objectContaining({ scheme: 'Storefront' }) })
    );
  });

  it('refuses an Android app with product flavors and no build.android.task, listing the flavor tasks, before Gradle starts', async () => {
    const tasks = [':app:assembleDevRelease', ':app:assembleProdRelease'];
    const builder = fakeBuilder({ listAndroidFlavorTasks: vi.fn(async () => tasks) });

    await expect(build({ toBuild: ANDROID })).rejects.toThrow(
      /Set build\.android\.task[\s\S]*:app:assembleDevRelease\n\s*:app:assembleProdRelease/
    );
    expect(builder.compile).not.toHaveBeenCalled();
    expect(builder.listAndroidFlavorTasks).toHaveBeenCalledTimes(1);

    await expect(
      build({ toBuild: ANDROID, settings: { android: { task: tasks[0] } } })
    ).resolves.toBeDefined();
    expect(builder.listAndroidFlavorTasks).toHaveBeenCalledTimes(1);
  });

  it('refuses a build.ios.configuration the app target lacks, listing the ones it has, before Xcode starts', async () => {
    const appTarget = {
      appSchemes: ['Storefront'],
      configurations: ['DEV.DEBUG', 'DEV.RELEASE'],
      archiveConfiguration: 'DEV.RELEASE',
    };
    const builder = fakeBuilder({ readIosAppTarget: async () => appTarget });

    await expect(
      build({ toBuild: IOS, settings: { ios: { configuration: 'Release' } } })
    ).rejects.toThrow(
      `Can't pick an iOS configuration: the app has no "Release". It has DEV.DEBUG, DEV.RELEASE.`
    );
    expect(builder.compile).not.toHaveBeenCalled();

    // The name is matched without regard to case, and Xcode gets the app's own spelling.
    await build({ toBuild: IOS, settings: { ios: { configuration: 'dev.release' } } });
    expect(builder.compile).toHaveBeenCalledWith(
      expect.objectContaining({ ios: { scheme: 'Storefront', configuration: 'DEV.RELEASE' } })
    );
  });

  it('refuses Android when no Java is found, naming JDK 17 and JAVA_HOME', async () => {
    fakeBuilder({ javaVersion: async () => null });

    await expect(build({ toBuild: ANDROID })).rejects.toThrow(
      /no Java was found\.\nInstall JDK 17 or newer, or point JAVA_HOME at one\./
    );
  });

  it('refuses Android on a Java older than 17, naming the version it found', async () => {
    fakeBuilder({ javaVersion: async () => 11 });

    await expect(build({ toBuild: ANDROID })).rejects.toThrow(
      /Java 11 was found, and the build needs 17 or newer/
    );
  });

  it('refuses Android when no Android SDK is found, naming ANDROID_HOME and sdk.dir', async () => {
    fakeBuilder({ hasTool: async (tool) => tool !== 'android-sdk' });

    await expect(build({ toBuild: ANDROID })).rejects.toThrow(
      /no Android SDK was found\.\nSet ANDROID_HOME, or add sdk\.dir to android\/local\.properties\./
    );
  });

  it('checks the machine for every platform before the first build starts', async () => {
    // Android could build; iOS cannot. Android, first in line, must not be compiled.
    const builder = fakeBuilder({ hasTool: async (tool) => tool !== 'xcode' });

    await expect(build({ toBuild: BOTH })).rejects.toThrow(/Xcode was not found/);
    expect(builder.findCachedBuild).not.toHaveBeenCalled();
    expect(builder.compile).not.toHaveBeenCalled();
  });

  it('keys the local build cache by the platform, the base fingerprint and the build settings', async () => {
    const settings: BuildSettings = { env: { STORYBOOK: '1' } };
    const builder = fakeBuilder();

    await build({ toBuild: BOTH, settings });

    const keys = builder.findCachedBuild.mock.calls.map(([{ cacheKey }]) => cacheKey);
    expect(keys).toEqual([
      `android-${FINGERPRINT}-${buildSettingsDigest(settings, 'android').slice(0, 12)}-arm64-v8a-x86_64`,
      `ios-${FINGERPRINT}-${buildSettingsDigest(settings, 'ios').slice(0, 12)}`,
    ]);
    expect(keys[0]).toMatch(/^android-[0-9a-f]{64}-[0-9a-f]{12}-arm64-v8a-x86_64$/);
    expect(builder.keepInCache).toHaveBeenCalledWith(
      expect.objectContaining({ platform: 'android', cacheKey: keys[0], path: '/built/android' })
    );
  });

  it('takes an app build from the local build cache and compiles nothing', async () => {
    const builder = fakeBuilder({
      findCachedBuild: async () => '/cache/build-cache/android-key/app-release.apk',
    });

    const { appBuildPaths } = await build({ toBuild: ANDROID, command: 'build' });

    expect(appBuildPaths).toEqual({ android: '/cache/build-cache/android-key/app-release.apk' });
    expect(builder.compile).not.toHaveBeenCalled();
    expect(builder.generateNativeFolder).not.toHaveBeenCalled();
    expect(builder.keepInCache).not.toHaveBeenCalled();
  });

  it('also keeps the app build under the fingerprint taken after pod install when the install changed files', async () => {
    const afterInstall = 'b'.repeat(64);
    const builder = fakeBuilder({
      compile: async () => ({
        ok: true as const,
        path: '/built/ios',
        sizeMb: '53.90',
        seconds: 88,
        podFilesChanged: [],
        podInstallChangedFiles: true,
      }),
    });
    const computeFingerprint = vi.fn(async () => ({
      android: { hash: null },
      ios: { hash: afterInstall },
    }));
    uninstallNativeBuild = installNativeBuild({ computeFingerprint } as unknown as NativeBuild);

    await build({ toBuild: IOS });

    const keyAfter = (baseFingerprint: string) =>
      cacheKeyOf({ baseFingerprint, platform: 'ios', settings: {} });
    expect(computeFingerprint).toHaveBeenCalledWith(projectRoot, 'test');
    const kept = (
      builder.keepInCache.mock.calls as unknown as [{ cacheKey: string; path: string }][]
    ).map(([call]) => call);
    expect(kept.map((call) => call.cacheKey)).toEqual([
      keyAfter(FINGERPRINT),
      keyAfter(afterInstall),
    ]);
    expect(kept.map((call) => call.path)).toEqual(['/built/ios', '/built/ios']);
  });

  it('computes no second fingerprint when pod install changed nothing', async () => {
    const builder = fakeBuilder();
    const computeFingerprint = vi.fn();
    uninstallNativeBuild = installNativeBuild({ computeFingerprint } as unknown as NativeBuild);

    await build({ toBuild: IOS });

    expect(computeFingerprint).not.toHaveBeenCalled();
    expect(builder.keepInCache).toHaveBeenCalledTimes(1);
  });

  // The first run's fingerprint was taken before its build; the retry's is taken over the tree the
  // build left (a rewritten Podfile.lock), so the build must be kept under that one too. The
  // project's own command says nothing of what it rewrote, so its tree is always asked again.
  it('a push that failed after its build, run again on the unchanged tree, takes the app build from the cache', async () => {
    const afterTheBuild = 'c'.repeat(64);
    const roads: [string, BuildSettings, { podInstallChangedFiles?: true }][] = [
      ["Sherlo's build, whose pod install changed files", {}, { podInstallChangedFiles: true }],
      [
        "the project's own command",
        { ios: { command: 'fastlane sherlo', output: 'App.tar.gz' } },
        {},
      ],
    ];
    for (const [road, settings, install] of roads) {
      const cache = new Map<string, string>();
      const builder = fakeBuilder({
        findCachedBuild: async ({ cacheKey }) => cache.get(cacheKey) ?? null,
        keepInCache: async ({ cacheKey, path: appPath }) => void cache.set(cacheKey, appPath),
        compile: async () => ({
          ok: true as const,
          path: '/built/ios',
          sizeMb: '53.90',
          seconds: 88,
          podFilesChanged: [],
          ...install,
        }),
      });
      const computeFingerprint = vi.fn(async () => ({
        android: { hash: null },
        ios: { hash: afterTheBuild },
      }));
      uninstallNativeBuild = installNativeBuild({ computeFingerprint } as unknown as NativeBuild);

      // The push fails after this, so nothing of it reaches Sherlo; the retry asks the cache again.
      await build({ toBuild: IOS, settings });
      const retry = await build({
        toBuild: IOS,
        settings,
        fingerprints: { android: { hash: null }, ios: { hash: afterTheBuild } },
      });

      expect(retry.madeBy, road).toEqual({ ios: 'build-cache' });
      expect(retry.appBuildPaths, road).toEqual({ ios: '/built/ios' });
      expect(builder.compile, road).toHaveBeenCalledTimes(1);
      uninstallBuilder();
      uninstallNativeBuild();
    }
  });

  // Two trees with no fingerprint would share one key, so the cache could serve the other's app.
  it('with no fingerprint the app is built fresh, and the build cache is neither read nor kept', async () => {
    const builder = fakeBuilder({
      findCachedBuild: async () => '/cache/build-cache/another-tree/app-release.apk',
      compile: async ({ platform }: { platform: Platform }) => ({
        ok: true as const,
        path: `/built/${platform}`,
        sizeMb: '53.90',
        seconds: 88,
        podFilesChanged: [],
        podInstallChangedFiles: true,
      }),
    });
    const computeFingerprint = vi.fn();
    uninstallNativeBuild = installNativeBuild({ computeFingerprint } as unknown as NativeBuild);

    const { appBuildPaths, madeBy } = await build({ toBuild: BOTH, fingerprints: NO_FINGERPRINT });

    expect(appBuildPaths).toEqual({ android: '/built/android', ios: '/built/ios' });
    expect(madeBy).toEqual({ android: 'compiled', ios: 'compiled' });
    expect(builder.findCachedBuild).not.toHaveBeenCalled();
    expect(builder.keepInCache).not.toHaveBeenCalled();
    expect(computeFingerprint).not.toHaveBeenCalled();
  });

  // No bundle can be spliced without a base to name, and the app was just built from this tree, so
  // the JS bundle inside it is the project's own: the push goes on with it, saying why.
  it("with no fingerprint the push runs on the app's embedded bundle and warns the fingerprint was skipped", async () => {
    fakeBuilder();
    // The extra pass that makes each app's module map, over a bundler that writes none.
    const bundle = {
      bundlePath: '/bundled/main.jsbundle',
      bundleSizeMb: 1,
      bundleFormat: 'plain-js',
      bundler: 'metro',
      assets: [],
      storyClosureKeys: null,
    } satisfies PosedBundle;
    uninstallBundler = installBundler(posedBundler({ android: bundle, ios: bundle }));
    const { appBuildPaths, platformRows, madeBy } = await build({
      toBuild: BOTH,
      fingerprints: NO_FINGERPRINT,
    });
    const binary = (platform: Platform) => ({
      hash: `${platform}-hash`,
      fileName: `${platform}-app`,
      s3Key: `${platform}-s3-key`,
      buildType: 'preview' as const,
    });
    const openBuild = vi.fn<
      (request: Record<string, unknown>) => Promise<{ build: { index: number } }>
    >(async () => ({ build: { index: 5 } }));
    const extractGateMetadataFor = vi.fn();
    const effects = {
      resolveBinaries: async () => ({
        binariesInfo: { android: binary('android'), ios: binary('ios'), sdkVersion: '2.0.0' },
        nextBuildIndex: 5,
      }),
      resolveGitInfo: async () => ({ branchName: 'main', commitHash: 'abc', commitName: 'feat' }),
      openBuild,
      binaryUpload: { readBinary: vi.fn(), putBinary: vi.fn() },
      baseRegistration: { extractGateMetadataFor },
      // Never reached: a push with nothing to splice bundles nothing.
      freshBundle: {},
    } as unknown as PushEffects;
    const credential = { kind: 'projectToken', token: 't', projectIndex: 7, teamId: 'team1234' };

    const { stdout } = await captureTranscript(async () => {
      await uploadOrReuseBuildsAndRunTests({
        commandParams: {
          projectRoot,
          credential,
          devices: [{ id: 'pixel.7' }, { id: 'iphone.15' }],
        } as never,
        appBuildPaths,
        fingerprints: NO_FINGERPRINT,
        platformRows,
        appBuilds: {
          android: { madeBy: madeBy.android!, why: { reason: 'nothing-stored' } },
          ios: { madeBy: madeBy.ios!, why: { reason: 'nothing-stored' } },
        },
        effects,
      });
    });

    const opened = openBuild.mock.calls[0][0] as Record<string, any>;
    expect(opened.buildRunConfig.android).toEqual(
      expect.objectContaining({ s3Key: 'android-s3-key' })
    );
    expect(opened.buildRunConfig.android).not.toHaveProperty('jsBundleS3Key');
    expect(opened.buildRunConfig.ios).not.toHaveProperty('jsBundleS3Key');
    expect(opened).not.toHaveProperty('baseFingerprints');
    expect(extractGateMetadataFor).not.toHaveBeenCalled();
    const warning = 'Fingerprint skipped - @expo/fingerprint returned an empty hash.';
    expect(stdout.split(warning)).toHaveLength(2);
    expect(stdout).toContain('The Android bundle holds no module manifest; continuing without it.');
    expect(stdout).not.toContain('Staged uploads unavailable');
  });

  it('a changed build setting misses the local build cache', () => {
    const keyOf = (settings: BuildSettings) =>
      cacheKeyOf({ baseFingerprint: FINGERPRINT, platform: 'android', settings });

    const base: BuildSettings = {
      env: { STORYBOOK: '1' },
      android: { task: ':app:assembleRelease' },
    };
    expect(keyOf(base)).not.toEqual(keyOf({ ...base, env: { STORYBOOK: '0' } }));
    expect(keyOf(base)).not.toEqual(keyOf({ ...base, android: { task: ':app:assembleStaging' } }));
    expect(keyOf(base)).not.toEqual(keyOf({ ...base, easProfile: 'preview' }));
    // The same settings, written in another order, are the same build.
    expect(keyOf({ env: { A: '1', B: '2' } })).toEqual(keyOf({ env: { B: '2', A: '1' } }));
    // Neither `tool` nor `parallel` shapes the app build, and nor do the other platform's keys.
    expect(keyOf(base)).toEqual(keyOf({ ...base, parallel: true, ios: { scheme: 'Other' } }));
  });

  it('an Android cache key carries the processor kinds and an iOS key does not', () => {
    const android = cacheKeyOf({ baseFingerprint: FINGERPRINT, platform: 'android', settings: {} });
    const ios = cacheKeyOf({ baseFingerprint: FINGERPRINT, platform: 'ios', settings: {} });
    expect(android).toMatch(/^android-.+-[0-9a-f]{12}-arm64-v8a-x86_64$/);
    expect(ios).toMatch(/^ios-.+-[0-9a-f]{12}$/);
  });

  it("keeps the local build cache in --build-cache, else build-cache in SHERLO_CACHE_DIR, else in the computer's cache folder", async () => {
    vi.stubEnv('HOME', '/home/dev');
    vi.stubEnv('XDG_CACHE_HOME', '/xdg');

    fakeBuilder({ hostSystem: () => 'macos' });
    vi.stubEnv('SHERLO_CACHE_DIR', '/ci/cache');
    expect(localBuildCacheFolder('/flag/cache')).toBe('/flag/cache');
    expect(localBuildCacheFolder(undefined)).toBe('/ci/cache/build-cache');

    // A Mac keeps it in its own cache folder, whatever XDG_CACHE_HOME says.
    vi.stubEnv('SHERLO_CACHE_DIR', '');
    expect(localBuildCacheFolder(undefined)).toBe('/home/dev/Library/Caches/sherlo/build-cache');

    uninstallBuilder();
    fakeBuilder({ hostSystem: () => 'linux' });
    expect(localBuildCacheFolder(undefined)).toBe('/xdg/sherlo/build-cache');
    vi.stubEnv('XDG_CACHE_HOME', '');
    expect(localBuildCacheFolder(undefined)).toBe('/home/dev/.cache/sherlo/build-cache');

    // The build asks the cache in that folder, never in the project.
    uninstallBuilder();
    const builder = fakeBuilder();
    vi.stubEnv('SHERLO_CACHE_DIR', '/ci/cache');
    await build({ toBuild: ANDROID });
    expect(builder.findCachedBuild).toHaveBeenCalledWith(
      expect.objectContaining({ cacheDir: '/ci/cache/build-cache' })
    );
  });

  it('writes .sherlo/.gitignore ignoring everything but data.json the first time it writes the folder', async () => {
    fakeBuilder();
    const gitignore = path.join(projectRoot, '.sherlo', '.gitignore');

    await build({ toBuild: ANDROID });

    expect(fs.readFileSync(gitignore, 'utf8')).toBe('*\n!.gitignore\n!data.json\n');

    // A .gitignore that is there is the developer's: it is never written over.
    fs.writeFileSync(gitignore, '*\n');
    expect(makeProjectSherloFolder(projectRoot)).toBe(path.join(projectRoot, '.sherlo'));
    expect(fs.readFileSync(gitignore, 'utf8')).toBe('*\n');
  });

  it('a cache hit in sherlo test compiles nothing and its row says it came from the local build cache', async () => {
    const builder = fakeBuilder({ findCachedBuild: async () => '/cache/app-release.apk' });

    let platformRows: unknown[] = [];
    const { stdout } = await captureTranscript(async () => {
      ({ platformRows } = await build({ toBuild: ANDROID, command: 'test' }));
    });

    expect(builder.compile).not.toHaveBeenCalled();
    expect(platformRows).toEqual([
      { platform: 'android', appBuild: 'reused-from-local-build-cache' },
    ]);
    expect(stdout).toContain('Reused from the local build cache');
  });

  describe('an iOS build and the native module', () => {
    const appTarget = {
      appSchemes: ['Storefront'],
      configurations: ['Debug', 'Release'],
      archiveConfiguration: 'Release',
    };

    function writePodsLinking(configuration: string, content: string) {
      const folder = path.join(projectRoot, 'ios/Pods/Target Support Files/Pods-Storefront');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, `Pods-Storefront.${configuration}.xcconfig`), content);
    }

    it('a cached build made without the native module is not reused', async () => {
      const builder = fakeBuilder({
        readIosAppTarget: async () => appTarget,
        findCachedBuild: async () => '/cache/Storefront.app',
      });
      // Sherlo is linked into Debug only, so the Release build would lack it.
      writePodsLinking('debug', 'OTHER_LDFLAGS = -l"sherlo-react-native-storybook"');
      writePodsLinking('release', 'OTHER_LDFLAGS = -l"other"');

      const { iosConfiguration } = await build({ toBuild: IOS });

      expect(builder.findCachedBuild).not.toHaveBeenCalled();
      expect(builder.compile).toHaveBeenCalledTimes(1);
      expect(iosConfiguration).toBe('Release');
    });

    it('a cached build made with the native module is looked up under a key of its own and reused', async () => {
      const builder = fakeBuilder({
        readIosAppTarget: async () => appTarget,
        findCachedBuild: async () => '/cache/Storefront.app',
      });
      writePodsLinking('release', 'OTHER_LDFLAGS = -l"sherlo-react-native-storybook"');

      await build({ toBuild: IOS });

      const [{ cacheKey }] = builder.findCachedBuild.mock.calls[0];
      expect(cacheKey).toMatch(/-sherlo$/);
      expect(builder.compile).not.toHaveBeenCalled();
    });
  });

  it('generates the native folder with expo prebuild only when it is missing in an Expo app', async () => {
    const builder = fakeBuilder();
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({ dependencies: { expo: '54.0.0' } })
    );

    await build({ toBuild: ANDROID, settings: { env: { STORYBOOK: '1' } } });
    expect(builder.generateNativeFolder).toHaveBeenCalledWith({
      platform: 'android',
      projectRoot,
      env: { STORYBOOK: '1' },
    });

    // A React Native app with no Expo has no prebuild to run.
    builder.generateNativeFolder.mockClear();
    fs.writeFileSync(path.join(projectRoot, 'package.json'), JSON.stringify({ dependencies: {} }));
    await build({ toBuild: ANDROID });
    expect(builder.generateNativeFolder).not.toHaveBeenCalled();
  });

  it("asks for an Expo app's iOS schemes only after expo prebuild made its ios folder", async () => {
    const schemesListed: boolean[] = [];
    const builder = fakeBuilder({
      listIosSchemes: async () => {
        schemesListed.push(fs.existsSync(path.join(projectRoot, 'ios')));
        return ['Storefront'];
      },
      generateNativeFolder: async () => {
        fs.mkdirSync(path.join(projectRoot, 'ios'));
      },
    });
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({ dependencies: { expo: '54.0.0' } })
    );

    await build({ toBuild: IOS });

    expect(builder.compile).toHaveBeenCalledTimes(1);
    expect(schemesListed).toEqual([true]);
  });

  it('never runs expo prebuild over a native folder that is there', async () => {
    const builder = fakeBuilder();
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({ dependencies: { expo: '54.0.0' } })
    );
    fs.mkdirSync(path.join(projectRoot, 'android'));

    await build({ toBuild: ANDROID });

    expect(builder.generateNativeFolder).not.toHaveBeenCalled();
    expect(builder.compile).toHaveBeenCalledTimes(1);
  });

  it('builds the platforms one after the other unless parallel builds are asked for', async () => {
    let compiling = 0;
    let mostAtOnce = 0;
    const builder = fakeBuilder({
      compile: async ({ platform }) => {
        compiling += 1;
        mostAtOnce = Math.max(mostAtOnce, compiling);
        await new Promise((resolve) => setImmediate(resolve));
        compiling -= 1;
        return {
          ok: true,
          path: `/built/${platform}`,
          sizeMb: '1',
          seconds: 1,
          podFilesChanged: [],
        };
      },
    });

    await build({ toBuild: BOTH });
    expect(mostAtOnce).toBe(1);

    mostAtOnce = 0;
    await build({ toBuild: BOTH, settings: { parallel: true } });
    expect(mostAtOnce).toBe(2);

    expect(builder.hostSystem).toHaveBeenCalled();
  });

  it("a failed build prints the log's last lines, uploads nothing and exits 2", async () => {
    const builder = fakeBuilder({
      compile: async () => ({
        ok: false,
        seconds: 72,
        lastLines: ['FAILURE: Build failed with an exception.'],
      }),
    });

    const { stdout } = await captureTranscript(async () => {
      await expect(build({ toBuild: BOTH })).rejects.toThrow('process.exit(2)');
    });

    expect(process.exit).toHaveBeenCalledWith(2);
    expect(stdout).toContain('FAILURE: Build failed with an exception.');
    expect(stdout).toContain('.sherlo/build-android.log');
    // Nothing is kept, and the second platform is never built: the run ends on the first failure.
    expect(builder.keepInCache).not.toHaveBeenCalled();
    expect(builder.compile).toHaveBeenCalledTimes(1);
  });

  it('prints the pod install warning once, under the iOS row, naming the files to commit', async () => {
    fakeBuilder({
      compile: async ({ platform }) => ({
        ok: true,
        path: `/built/${platform}`,
        sizeMb: '1',
        seconds: 1,
        podFilesChanged:
          platform === 'ios'
            ? ['ios/Podfile.lock', 'ios/Storefront.xcodeproj/project.pbxproj']
            : [],
      }),
    });

    const { stdout } = await captureTranscript(async () => {
      await build({ toBuild: BOTH });
    });

    const warning =
      'Pod install changed files that git does not track. Commit them so the next run can reuse the iOS app build:';
    expect(stdout.split(warning)).toHaveLength(2);
    const iosRowAt = stdout.indexOf('iOS');
    expect(stdout.indexOf(warning)).toBeGreaterThan(iosRowAt);
    expect(stdout.indexOf('ios/Podfile.lock')).toBeGreaterThan(stdout.indexOf(warning));
    expect(stdout).toContain('ios/Storefront.xcodeproj/project.pbxproj');
  });

  it('an iOS folder expo prebuild made gets no pod install warning', async () => {
    fakeBuilder({
      generateNativeFolder: async () => {
        fs.mkdirSync(path.join(projectRoot, 'ios'));
      },
      compile: async () => ({
        ok: true,
        path: '/built/ios',
        sizeMb: '1',
        seconds: 1,
        podFilesChanged: ['ios/Podfile.lock'],
      }),
    });
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      JSON.stringify({ dependencies: { expo: '54.0.0' } })
    );

    const { stdout } = await captureTranscript(async () => {
      await build({ toBuild: IOS });
    });

    expect(stdout).not.toContain('Pod install changed files');
    expect(stdout).not.toContain('ios/Podfile.lock');
  });

  it("on a failed build, the list of native changes sits above the log's last lines", async () => {
    fakeBuilder({
      compile: async () => ({
        ok: false,
        seconds: 72,
        lastLines: ['> Task :app:compileReleaseKotlin FAILED'],
      }),
    });

    const { stdout } = await captureTranscript(async () => {
      await expect(
        build({
          toBuild: [
            {
              platform: 'android',
              why: {
                reason: 'native-changed',
                storedBuildIndex: 12,
                changesSince: {
                  storedBuildIndex: 12,
                  changes: [{ change: 'changed', file: 'android/app/build.gradle' }],
                },
              },
            },
          ],
        })
      ).rejects.toThrow('process.exit(2)');
    });

    const changeAt = stdout.indexOf('android/app/build.gradle');
    const lastLineAt = stdout.indexOf('> Task :app:compileReleaseKotlin FAILED');
    expect(changeAt).toBeGreaterThan(-1);
    expect(lastLineAt).toBeGreaterThan(changeAt);
  });

  it("a project's own build command replaces Sherlo's and skips the machine checks", async () => {
    // A Linux machine with no Java and no tools: Sherlo's own builds could not run here.
    const builder = fakeBuilder({
      hostSystem: () => 'linux',
      hasTool: async () => false,
      javaVersion: async () => null,
    });

    const { appBuildPaths } = await build({
      toBuild: BOTH,
      settings: {
        android: { command: './scripts/build-android.sh', output: 'out/app.apk' },
        ios: { command: 'fastlane sherlo', output: 'out/App.tar.gz' },
      },
    });

    expect(builder.hasTool).not.toHaveBeenCalled();
    expect(builder.javaVersion).not.toHaveBeenCalled();
    expect(builder.listIosSchemes).not.toHaveBeenCalled();
    expect(builder.compile).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'android',
        custom: { command: './scripts/build-android.sh', output: 'out/app.apk' },
      })
    );
    expect(builder.compile).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'ios',
        custom: { command: 'fastlane sherlo', output: 'out/App.tar.gz' },
      })
    );
    expect(appBuildPaths).toEqual({ android: '/built/android', ios: '/built/ios' });
  });

  it("a project's own build command runs with the variables Sherlo's own build sets", async () => {
    const builder = fakeBuilder();
    const env = { STORYBOOK_ENABLED: 'true', NEW_ARCH_ENABLED: '1' };

    await build({
      toBuild: BOTH,
      settings: {
        env,
        easProfile: 'sherlo',
        android: { command: './scripts/build-android.sh', output: 'out/app.apk' },
      },
    });

    // Android runs the project's own command, iOS Sherlo's: the seam is handed the same variables
    // for both, and composes the build's environment from them the one way it always does.
    const [ownCommand, sherlosOwn] = builder.compile.mock.calls.map(([params]) => params);
    expect(ownCommand).toMatchObject({ platform: 'android', custom: expect.anything() });
    expect(sherlosOwn).not.toHaveProperty('custom');
    expect(ownCommand).toMatchObject({ env, easProfile: 'sherlo' });
    expect(sherlosOwn).toMatchObject({ env, easProfile: 'sherlo' });
  });
});
