/**
 * `sherlo eas-build-on-complete`, the hook Expo runs when an EAS build ends: it delivers the app
 * into the test `sherlo test` opened, or closes that test when no app is coming.
 *
 * The command runs for real over real app files, against the faked outside world: EAS is its
 * environment variables, and the service is what a case answers for.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { gunzipSync } from 'zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../__tests__/outsideWorld/project';
import easBuildOnComplete from '..';

/** The hand-over file `sherlo test` wrote: the test, its one-build ticket, its team and project. */
const HAND_OVER = { buildIndex: 5, ticket: 'sbt_the-ticket', teamId: 'team1234', projectIndex: 7 };

const APK = 'android/app/build/outputs/apk/release/app-release.apk';
const MODULE_MAP = {
  version: 1,
  header: {},
  moduleHashes: {},
  storyClosures: { './A.stories.tsx': [], './B.stories.tsx': [] },
};

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  Object.assign(process.env, {
    EAS_BUILD_RUNNER: 'eas-build',
    EAS_BUILD_PROFILE: 'preview',
    EAS_BUILD_PLATFORM: 'android',
    // The package manager running this suite names its own script here.
    npm_lifecycle_event: 'eas-build-on-complete',
  });
  delete process.env.EAS_BUILD_STATUS;

  world.service.answer('closeBuild', { build: { index: 5 } });
  world.service.answer('getNextBuildInfo', ({ platforms, binaryHashes }) => ({
    nextBuildIndex: 5,
    binariesInfo: Object.fromEntries(
      platforms.map((platform: string) => [
        platform,
        { hash: binaryHashes[platform], ...uploadSlot(`${platform}/app`) },
      ])
    ),
  }));
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: {
      android: {
        jsBundle: uploadSlot('android/bundle'),
        assets: uploadSlot('android/assets'),
        manifest: uploadSlot('android/module-map'),
      },
    },
  });
  world.service.answer('asyncUpload', { couldRunThisBuildRightNow: false });
});

afterEach(async () => {
  await world.close();
});

const uploadSlot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });

function project(handOver?: object, files: ProjectFiles = {}): string {
  return world.project({
    'package.json': { name: 'app' },
    'eas.json': { build: { preview: {} } },
    ...(handOver ? { '.sherlo/data.json': handOver } : {}),
    ...files,
  });
}

const hook = (profile?: string) =>
  world.run(() => easBuildOnComplete((profile ? { profile } : {}) as never));

const requests = (operation: string) => world.service.requests(operation);

/** An APK where Android builds leave one, holding the SDK's version as every app build does. */
function writeApk(projectRoot: string, at: string = APK): void {
  const folder = path.join(world.root, 'apk');
  writeFiles(folder, {
    'assets/index.android.bundle': 'var app = 1;',
    'assets/sherlo.json': { version: '2.0.0' },
  });
  fs.mkdirSync(path.dirname(path.join(projectRoot, at)), { recursive: true });
  execFileSync('zip', ['-q', '-r', path.join(projectRoot, at), '.'], { cwd: folder });
}

describe('sherlo eas-build-on-complete', () => {
  it('the EAS profile comes from --profile or the hand-over file', async () => {
    // A failed build shows whether the hook answered for the profile: only then does it close.
    process.env.EAS_BUILD_STATUS = 'errored';
    const rows: [string, object, string | undefined, boolean][] = [
      ['--profile', HAND_OVER, 'preview', true],
      ['--profile as a list', HAND_OVER, 'production,preview', true],
      ['--profile over the file', { ...HAND_OVER, profile: 'production' }, 'preview', true],
      ['the hand-over file', { ...HAND_OVER, profile: 'preview' }, undefined, true],
      ['the file names another', { ...HAND_OVER, profile: 'production' }, undefined, false],
    ];
    let closed = 0;
    for (const [name, handOver, profile, answers] of rows) {
      project(handOver);
      await hook(profile);
      closed += answers ? 1 : 0;
      expect(requests('closeBuild'), name).toHaveLength(closed);
    }

    project(HAND_OVER);
    const neither = await hook();

    expect(neither.exitCode).toBe(1);
    expect(neither.error!.message).toContain(
      "Can't upload the EAS build: no EAS profile is named. .sherlo/data.json names none, and --profile was not passed."
    );
    expect(requests('closeBuild')).toHaveLength(closed);
  });

  it('a build EAS did not hand over does nothing', async () => {
    process.env.EAS_BUILD_STATUS = 'errored';
    const rows: [string, object | undefined, Record<string, string>, string][] = [
      [
        'built locally',
        HAND_OVER,
        { EAS_BUILD_RUNNER: 'local' },
        'EAS builds were created locally',
      ],
      ['another profile', HAND_OVER, { EAS_BUILD_PROFILE: 'production' }, 'EAS profiles mismatch'],
      ['no hand-over file', undefined, {}, 'Sherlo temporary file not found'],
    ];

    for (const [name, handOver, environment, said] of rows) {
      project(handOver);
      Object.assign(
        process.env,
        { EAS_BUILD_RUNNER: 'eas-build', EAS_BUILD_PROFILE: 'preview' },
        environment
      );

      const run = await hook('preview');

      expect(run.error, name).toBeUndefined();
      expect(run.output, name).toContain(said);
    }
    expect(requests('closeBuild')).toEqual([]);
    expect(requests('getNextBuildInfo')).toEqual([]);
  });

  it('an errored or cancelled EAS build closes the test', async () => {
    // Expo's machine knows no address of its own: the one in the hand-over file is the only right one.
    project({ ...HAND_OVER, apiUrl: world.service.url });
    const rows: [string, Record<string, string>, string][] = [
      [
        'android',
        { EAS_BUILD_STATUS: 'errored' },
        "The EAS build failed on Expo's servers, so Test 5 can't run.",
      ],
      [
        'ios',
        { npm_lifecycle_event: 'eas-build-on-cancel' },
        "The EAS build was canceled, so Test 5 can't run.",
      ],
    ];

    for (const [platform, environment, said] of rows) {
      delete process.env.EAS_BUILD_STATUS;
      process.env.SHERLO_API_URL = 'http://127.0.0.1:1';
      Object.assign(process.env, { EAS_BUILD_PLATFORM: platform }, environment);

      const run = await hook('preview');

      expect(run.exitCode, platform).toBe(1);
      expect(run.error!.message).toContain(said);
      const { headers, variables } = requests('closeBuild').at(-1)!;
      expect(headers.authorization).toBe('sbt_the-ticket');
      expect(variables).toEqual({
        buildIndex: 5,
        projectIndex: 7,
        teamId: 'team1234',
        runError: 'user_easCloudBuild',
        runErrorPlatform: platform,
      });
    }
    expect(requests('getNextBuildInfo')).toEqual([]);
    expect(world.service.uploads).toEqual([]);
  });

  it('a finished build is uploaded with what the run needs', async () => {
    const pushTook = { hash: 'taken-by-the-push', nativeFingerprint: 'native-taken-by-the-push' };
    const projectRoot = project(
      {
        ...HAND_OVER,
        fingerprints: { android: pushTook },
        buildSettingsDigests: { android: 'digest-of-android', ios: 'digest-of-ios' },
      },
      { 'node_modules/.cache/sherlo/module-manifest.json': JSON.stringify(MODULE_MAP) }
    );
    writeApk(projectRoot);
    const devices = [
      { id: 'pixel.7', osVersion: '13', locale: 'en_US', theme: 'light', fontScale: 'default' },
    ];
    const startedWith = (storiesInBundle: number | null) => ({
      couldRunThisBuildRightNow: true,
      startedRun: {
        devices,
        capture: [
          {
            platform: 'android',
            full: true,
            capturedStories: storiesInBundle ?? 0,
            storiesInBundle,
            reason: 'no main branch is set',
            // A field the service has no value for comes back null, never absent.
            storyFiles: null,
            newStoryFiles: null,
            changedStoryFiles: null,
            storyTitles: null,
          },
        ],
      },
    });
    world.service.answer('asyncUpload', startedWith(2));

    const run = await hook('preview');

    expect(run.error).toBeUndefined();
    expect(run.output).toMatch(/Test 5 +✔ Started: all 2 stories on 1 device/);
    const [{ headers, variables }] = requests('asyncUpload');
    expect(headers.authorization).toBe('sbt_the-ticket');
    expect(variables).toMatchObject({
      buildIndex: 5,
      projectIndex: 7,
      teamId: 'team1234',
      androidS3Key: 'android/app',
      sdkVersion: '2.0.0',
      binaryFileName: 'app-release.apk',
      manifestS3Key: 'android/module-map',
      buildSettingsDigest: 'digest-of-android',
      // The fingerprint the push took: the build has since written into the project.
      baseFingerprint: 'taken-by-the-push',
      nativeFingerprint: 'native-taken-by-the-push',
      gateMetadata: { android: expect.objectContaining({ hasEmbeddedBundle: true }) },
    });
    expect(variables).not.toHaveProperty('changedFiles');
    const uploaded = (name: string) => world.service.uploads.find((one) => one.name === name)!.body;
    expect(uploaded('android/app')).toEqual(fs.readFileSync(path.join(projectRoot, APK)));
    expect(JSON.parse(gunzipSync(uploaded('android/module-map')).toString())).toEqual(MODULE_MAP);

    // An older hand-over file names no digest, and a test the service cannot count prints no number.
    writeFiles(projectRoot, {
      '.sherlo/data.json': { ...HAND_OVER, fingerprints: { android: pushTook } },
    });
    world.service.answer('asyncUpload', startedWith(null));
    const older = await hook('preview');

    expect(requests('asyncUpload')[1].variables).not.toHaveProperty('buildSettingsDigest');
    expect(older.output).toMatch(/Started: all stories on 1 device/);
    expect(older.output).not.toContain('null');
  });

  it('the built app is found per profile and platform', async () => {
    const simulator = 'ios/build/Build/Products/Debug-iphonesimulator/MyApp.app';
    // With no fingerprint to register a base under, a row costs the search and the upload alone.
    const handOver = {
      ...HAND_OVER,
      fingerprints: { android: { hash: null }, ios: { hash: null } },
    };
    const profile = (platform: string, applicationArchivePath: string) => ({
      'eas.json': { build: { preview: { [platform]: { applicationArchivePath } } } },
    });
    const found: [string, string, ProjectFiles, string][] = [
      ['APK by default', 'android', {}, APK],
      ["the profile's path", 'android', profile('android', 'out/my.apk'), 'out/my.apk'],
      ["the profile's pattern", 'android', profile('android', 'custom/**/*.apk'), 'custom/a/b.apk'],
      ['simulator app of any configuration', 'ios', {}, simulator],
    ];

    for (const [name, platform, files, at] of found) {
      const projectRoot = project(handOver, files);
      process.env.EAS_BUILD_PLATFORM = platform;
      if (platform === 'ios') {
        writeFiles(path.join(projectRoot, at), {
          'main.jsbundle': 'var app = 1;',
          'assets/sherlo.json': { version: '2.0.0' },
        });
      } else {
        writeApk(projectRoot, at);
      }

      const run = await hook('preview');

      expect(run.error, name).toBeUndefined();
      expect(requests('asyncUpload').at(-1)!.variables.binaryFileName, name).toBe(
        path.basename(at)
      );
    }

    const refused: [string, string, ProjectFiles, string][] = [
      [
        'nothing matches',
        'ios',
        {},
        'Build file does not exist at path: ios/build/Build/Products/*-iphonesimulator/*.app',
      ],
      ['broken eas.json', 'android', { 'eas.json': '{ not json' }, 'Invalid'],
      ['unknown platform', 'windows', {}, 'Unsupported platform: windows'],
      ['missing eas.json', 'android', {}, 'Invalid'],
    ];
    for (const [name, platform, files, said] of refused) {
      const projectRoot = project(handOver, files);
      if (name === 'missing eas.json') fs.rmSync(path.join(projectRoot, 'eas.json'));
      process.env.EAS_BUILD_PLATFORM = platform;

      const run = await hook('preview');

      expect(run.error?.message, name).toContain(said);
    }
    expect(requests('asyncUpload')).toHaveLength(found.length);
  });
});
