/**
 * THE APP BUILDS A TEST BRINGS: what `sherlo test` reads out of each, which builds it refuses, and
 * what it does when an upload fails.
 *
 * The code runs for real over real app files, against the faked outside world
 * (`src/__tests__/outsideWorld`). The service refuses every build by default, so a build that passes
 * the checks ends with that refusal and nothing is bundled.
 */
import type { Platform } from '@sherlo/api-types';
import { execFileSync } from 'child_process';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import { uploadOrReuseBuildsAndRunTests } from '../../../commands/test';

type Params = Parameters<typeof uploadOrReuseBuildsAndRunTests>[0];

/** The app passed every check and the service was asked about it. */
const PASSED_THE_CHECKS = 'Your plan is inactive.';

let world: OutsideWorld;
let projectRoot: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  projectRoot = world.project(PROJECT_FILES);
  world.service.refuse('getNextBuildInfo', {
    errorType: 'PlanInactive',
    message: 'planIsInactive',
  });
});
afterEach(() => world.close());

describe('the processor types of an Android app', () => {
  const EXPO_ADVICE = '`expo-build-properties` plugin';
  const BARE_ADVICE = '`-PreactNativeArchitectures=arm64-v8a,x86_64`';

  it.each([
    { project: 'Expo', holds: ['x86_64'], lacks: 'arm64-v8a', advice: EXPO_ADVICE },
    { project: 'Expo', holds: ['arm64-v8a'], lacks: 'x86_64', advice: EXPO_ADVICE },
    { project: 'bare', holds: ['arm64-v8a'], lacks: 'x86_64', advice: BARE_ADVICE },
    {
      project: 'bare',
      holds: ['armeabi-v7a'],
      lacks: 'arm64-v8a and x86_64',
      advice: BARE_ADVICE,
    },
  ])(
    '$project app holding only $holds is refused, lacking $lacks',
    async ({ project, holds, lacks, advice }) => {
      const run = await push({ android: apk({ abis: holds, expo: project === 'Expo' }) });

      const message = run.error!.message;
      expect(message).toContain(`Android build is missing ${lacks} native libraries`);
      expect(message).toContain("Sherlo's Android simulators require arm64-v8a and x86_64");
      expect(message).toContain(`Detected ABIs: ${holds.join(', ')}`);
      expect(message).toContain('`unzip -l app.apk | grep lib/`');
      expect(message).toContain(advice);
      expect(message).not.toContain(advice === EXPO_ADVICE ? BARE_ADVICE : EXPO_ADVICE);
      expect(world.service.requests('getNextBuildInfo')).toEqual([]);
    }
  );

  it.each([
    { holds: ['arm64-v8a', 'x86_64'], app: 'an app holding both' },
    { holds: [], app: 'an app with no native libraries' },
  ])('$app passes', async ({ holds }) => {
    const run = await push({ android: apk({ abis: holds }) });

    expect(run.error!.message).toContain(PASSED_THE_CHECKS);
  });
});

describe('a build that cannot be tested', () => {
  it('without the native module it is refused, naming the configuration and the pod command', async () => {
    const run = await push({ ios: iosApp({ sherloJson: null }) }, 'UAT.RELEASE');

    const message = run.error!.message;
    expect(message).toContain('Invalid iOS build; Sherlo Native Module is missing');
    expect(message).toContain('The iOS app was built with the "UAT.RELEASE" configuration.');
    expect(message).toContain('SHERLO_BUILD=storybook pod install');
  });

  it('both builds without the native module are refused in one message', async () => {
    const run = await push({
      android: apk({ sherloJson: null }),
      ios: iosApp({ sherloJson: null }),
    });

    expect(run.error!.message).toContain(
      'Invalid Android and iOS builds; Sherlo Native Module is missing'
    );
  });

  it('development builds, which hold no JS bundle, are refused', async () => {
    const run = await push({ android: apk({ bundled: false }), ios: iosApp({ bundled: false }) });

    expect(run.error!.message).toContain(
      'Android and iOS builds are development builds; Standard testing requires preview simulator builds (with JS bundle)'
    );
  });
});

describe('the sherlo.json a build holds', () => {
  const inFramework = 'Frameworks/sherlo_react_native_storybook.framework/assets/sherlo.json';

  it("is found in the SDK framework's assets too", async () => {
    const run = await push({
      ios: iosApp({ sherloJson: null, files: { [inFramework]: { version: '2.0.0' } } }),
    });

    expect(run.error!.message).toContain(PASSED_THE_CHECKS);
  });

  it("is read from the app's own assets before the framework's", async () => {
    const run = await push({ ios: iosApp({ files: { [inFramework]: '{not valid json' } }) });

    expect(run.error!.message).toContain(PASSED_THE_CHECKS);
  });

  it('is refused when it is not valid JSON', async () => {
    const run = await push({ ios: iosApp({ sherloJson: '{not valid json' }) });

    expect(run.error!.message).toContain('Invalid assets/sherlo.json in iOS build');
  });

  it('that cannot be read fails the run with the reason', async () => {
    // A folder where the file should be.
    const run = await push({
      ios: iosApp({ sherloJson: null, files: { 'assets/sherlo.json/inside': '' } }),
    });

    expect(run.error!.message).toContain('EISDIR');
  });
});

it.each([
  { file: 'MyApp.ipa', says: 'Unsupported file format: MyApp.ipa' },
  { file: 'missing.apk', says: 'missing.apk' },
])('a build that is not there or not an app is named: $file', async ({ file, says }) => {
  const run = await push({ android: path.join(world.root, file) });

  expect(run.exitCode).toBe(1);
  expect(run.error!.message).toContain(says);
});

it('a failed upload is tried again after longer pauses, and no line holds the upload link', async () => {
  // Nothing listens on this port, so the failure's own message repeats the link.
  const link = 'http://127.0.0.1:1/uploads/signed-secret';
  world.service.answer('getNextBuildInfo', ({ binaryHashes }) => ({
    nextBuildIndex: 12,
    binariesInfo: { ios: { hash: binaryHashes.ios, s3Key: 'ios/app', url: link } },
  }));
  const slot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: {
      ios: {
        jsBundle: slot('bundle'),
        assets: slot('assets'),
        manifest: slot('module-map'),
        phoneSide: slot('phone-side'),
      },
    },
  });
  bundlerMakesIos();
  world.clock.freeze('2026-01-01T12:00:00Z');
  const timers = vi.spyOn(globalThis, 'setTimeout');

  const run = await world.clock.passUntil(push({ ios: iosApp() }));

  const pauses = timers.mock.calls
    .map(([, ms]) => ms!)
    // Waits of five seconds to a minute: shorter and longer timers are not the pauses.
    .filter((ms) => ms >= 5_000 && ms <= 60_000);
  expect(pauses).toEqual([5_000, 15_000]);
  expect(run.error!.message).toContain('Failed to upload iOS build after 3 attempts. Last error');
  expect(run.error!.message).toContain('<upload link>');
  expect(run.output).toContain('Upload error details:');
  expect(run.output + run.error!.message).not.toContain('signed-secret');
});

/* ========================================================================== */

const PROJECT_FILES: ProjectFiles = {
  'package.json': {
    name: 'my-app',
    main: 'index.js',
    dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
  },
  'src/Button.stories.tsx': 'export default { component: Button };\n',
  'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
  'node_modules/@sherlo/react-native-storybook/package.json': {
    name: '@sherlo/react-native-storybook',
    version: '2.0.0',
  },
  'node_modules/@sherlo/react-native-storybook/index.js': '',
};

/** The test `sherlo test` opens with these app builds. */
function push(appBuildPaths: Partial<Record<Platform, string>>, iosConfiguration?: string) {
  const fingerprint = {
    hash: 'the-base',
    nativeFingerprint: 'the-native-fingerprint',
    preimage: {
      nativeSources: [],
      nativeFolderFiles: [],
      lockfiles: [],
      autolinkedModules: [],
    },
  };

  return world.run(() =>
    uploadOrReuseBuildsAndRunTests({
      commandParams: {
        projectRoot,
        credential: {
          kind: 'projectToken',
          token: 'the-project-token',
          apiToken: 'the-api-token',
          projectIndex: 7,
          teamId: 'team1234',
        },
        devices: [{ id: 'pixel.7' }, { id: 'iphone.15' }],
        message: 'my message',
      } as unknown as Params['commandParams'],
      appBuildPaths,
      iosConfiguration,
      fingerprints: {
        android: fingerprint,
        ios: fingerprint,
      } as unknown as Params['fingerprints'],
      platformRows: [],
      gitInfo: { branchName: 'main', commitHash: 'abc1234', commitName: 'first commit' },
    })
  );
}

/** An Android app: a zip, as every APK is. */
function apk({
  abis = [] as string[],
  expo = false,
  bundled = true,
  sherloJson = { version: '2.0.0' } as object | null,
} = {}): string {
  const folder = path.join(world.root, 'android-app');
  writeFiles(folder, {
    'AndroidManifest.xml': 'the manifest',
    ...(bundled && { 'assets/index.android.bundle': 'the embedded bundle' }),
    ...(sherloJson && { 'assets/sherlo.json': sherloJson }),
    ...(expo && { 'assets/app.config': { sdkVersion: '52.0.0' } }),
    ...Object.fromEntries(abis.map((abi) => [`lib/${abi}/libapp.so`, 'native code'])),
  });
  const file = path.join(world.root, 'app.apk');
  execFileSync('zip', ['--quiet', '--no-dir-entries', '--recurse-paths', file, '.'], {
    cwd: folder,
  });
  return file;
}

/** An iOS app: a folder. */
function iosApp({
  bundled = true,
  sherloJson = { version: '2.0.0' } as object | string | null,
  files = {} as ProjectFiles,
} = {}): string {
  const folder = path.join(world.root, 'MyApp.app');
  writeFiles(folder, {
    'Info.plist': 'the app',
    ...(bundled && { 'main.jsbundle': 'the embedded bundle' }),
    ...(sherloJson && { 'assets/sherlo.json': sherloJson }),
    ...files,
  });
  return folder;
}

/** The project's bundler: writes the bundle and its module map, as the real one does. */
function bundlerMakesIos() {
  world.programs.on('npx', {
    argsInclude: ['react-native bundle'],
    writes: [
      { afterFlag: '--bundle-output', content: '// the fresh bundle\n'.padEnd(20_000) },
      { afterFlag: '--assets-dest', path: 'logo.png', content: 'a picture' },
      {
        path: 'node_modules/.cache/sherlo/module-manifest.json',
        content: JSON.stringify({
          version: 1,
          header: {},
          moduleHashes: { './src/Button.stories.tsx': 'a' },
          storyClosures: { './src/Button.stories.tsx': ['./src/Button.stories.tsx'] },
          storyCounts: { './src/Button.stories.tsx': 3 },
        }),
      },
    ],
  });
}
