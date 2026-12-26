/**
 * `sherlo test` building what the service refused, then pushing: what is built, what one job of a
 * split run does, and what the push reports about itself.
 *
 * The command runs for real over a project folder, against the faked outside world
 * (`src/__tests__/outsideWorld`): Gradle, Java, the bundler and the service answer.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { writeFiles, type ProjectFiles } from '../../../../__tests__/outsideWorld/project';
import { test as sherloTest } from '../..';

const PROJECT_TOKEN = 'posetokenposetokenposetokenpose1tm0000017';
const ANDROID = { id: 'pixel.7', osVersion: '14' };
const IOS = { id: 'iphone.15', osVersion: '17' };
const APK_FOLDER = 'app/build/outputs/apk/release';
const STORY_FILE = 'src/Button.stories.tsx';
const SCENE_FILE = 'src/Home.scenes.tsx';
/** What a platform that sends no app build names in its place. */
const NO_APP_BUILD = 'WAITING_FOR_ASYNC_UPLOAD';
type Platform = 'android' | 'ios';

let world: OutsideWorld;
/** An Android app holding both processor types, as base64. */
let apk: string;
let apkFolder: string;

beforeAll(() => {
  apkFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-apk-'));
  writeFiles(path.join(apkFolder, 'app'), {
    'AndroidManifest.xml': 'the manifest',
    'assets/index.android.bundle': 'the embedded bundle',
    'assets/sherlo.json': { version: '2.0.0' },
    'lib/x86_64/libapp.so': 'code',
    'lib/arm64-v8a/libapp.so': 'code',
  });
  // x86_64 goes in first, so the order the app lists its processor types is not the sorted one.
  for (const entries of ['lib/x86_64', '.']) {
    execFileSync('zip', ['--quiet', '--no-dir-entries', '--recurse-paths', '../app.apk', entries], {
      cwd: path.join(apkFolder, 'app'),
    });
  }
  apk = fs.readFileSync(path.join(apkFolder, 'app.apk')).toString('base64');
});
afterAll(() => fs.rmSync(apkFolder, { recursive: true, force: true }));

beforeEach(async () => {
  world = await openOutsideWorld();
  answerAsTheService();
});
afterEach(() => world.close());

describe('the platform the server refuses is built, the other sends its JavaScript', () => {
  it('builds only Android, in one test that reuses the stored iOS app build', async () => {
    const projectRoot = appProject({
      files: { 'eas.json': { build: { sherlo: { environment: 'preview' } } } },
    });
    machine();
    gate({ refused: ['android'], storedBuildIndex: { android: 12, ios: 3 } });

    const run = await runTest({ projectRoot });

    expect(run.error).toBeUndefined();
    expect(run.output).toMatch(/🤖 Android\s+✔ Built in [^\n]*, native code changed since Test 12/);
    expect(run.output).toMatch(/🍎 iOS\s+✔ Reused from Test 3/);
    const warning = `! eas.json profile "sherlo" uses variables stored on Expo's servers (environment: preview).`;
    expect(run.output.split(warning)).toHaveLength(2);
    expect(gradleBuilds()).toHaveLength(1);
    expect(world.programs.calls('xcodebuild')).toEqual([]);
    expect(world.service.requests('openBuild')).toHaveLength(1);
    const { buildRunConfig } = sent('openBuild');
    expect(buildRunConfig.android.s3Key).not.toBe(buildRunConfig.ios.s3Key);
    expect(buildRunConfig.ios.s3Key).toBe(NO_APP_BUILD);
    expect(uploadedNames()).toEqual(expect.arrayContaining(['android/app', 'ios/jsBundle']));
    expect(uploadedNames()).not.toContain('ios/app');
  });

  it('sends the branch and the fingerprint read before the build changed the project', async () => {
    const projectRoot = appProject({ config: { devices: [ANDROID] }, git: true });
    machine({
      alsoWrites: [
        { path: 'added-by-the-build.txt', content: 'new native file' },
        { path: '../.git/HEAD', content: 'ref: refs/heads/moved-by-the-build\n' },
      ],
    });
    // The service needs the app build only once it has seen the bundle, so git is read by then.
    gate({ refused: ['android'], onceTheBundleIsSeen: true });

    const run = await runTest({ projectRoot });

    expect(run.error).toBeUndefined();
    expect(gradleBuilds()).toHaveLength(1);
    const [{ variables: asked }] = world.service.requests('checkStagedGate');
    expect(sent('openBuild').baseFingerprints).toEqual({ android: asked.baseFingerprint });
    expect(sent('openBuild').gitInfo.branchName).toBe('main');
    expect(sent('openBuild').pushFacts.platforms.android.why).toBe('nothing-stored');
  });

  it('a rejected login stops the run before any build starts', async () => {
    const projectRoot = appProject();
    machine();
    world.service.route('POST', '/graphql', () => ({ status: 401, body: 'Unauthorized' }));

    const run = await runTest({ projectRoot });

    expect(run.exitCode).toBe(1);
    expect(run.error!.message).toContain('Invalid token');
    expect(gradleBuilds()).toEqual([]);
    expect(world.service.uploads).toEqual([]);
  });

  it('hands --bundle-dir to the push that follows the build', async () => {
    const projectRoot = appProject({ config: { devices: [ANDROID] } });
    const bundleDir = path.join(world.root, 'bundles');
    fs.mkdirSync(bundleDir);
    machine();
    gate({ refused: ['android'] });

    const run = await runTest({ projectRoot, bundleDir });

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain('🤖 Android  ✔ Built in');
    expect(run.error!.message).toContain(
      'The supplied bundle directory has no complete android bundle.'
    );
    const bundlerRuns = world.programs.calls('npx').filter(({ args }) => args.includes('bundle'));
    expect(bundlerRuns).toEqual([]);
  });

  it('a bundle with no stories is refused before anything is uploaded, naming build.env', async () => {
    const projectRoot = appProject({ config: { devices: [ANDROID] } });
    machine({ moduleMap: moduleMapOf({}) });
    gate({ refused: ['android'] });

    const run = await runTest({ projectRoot });

    expect(run.exitCode).toBe(1);
    expect(run.error!.message).toContain(
      "The app's bundle has no stories, so there's nothing to test"
    );
    expect(run.error!.message).toContain('"build": { "env"');
    expect(world.service.uploads).toEqual([]);
    expect(world.service.requests('openBuild')).toEqual([]);
  });
});

describe('the jobs of a split run', () => {
  it('a job that is not the last says which platform the run waits for, and joins with both', async () => {
    const projectRoot = appProject();
    machine();
    gate({ refused: [] });
    world.service.answer('joinBuild', { build: { index: 7 }, waitingFor: ['ios'] });
    // The attempt number is left out of the key: a job run again joins the run it belongs to.
    Object.assign(process.env, { ...GITHUB_JOB, GITHUB_RUN_ATTEMPT: '2' });

    const run = await runTest({ projectRoot, platform: 'android' });

    expect(run.error).toBeUndefined();
    expect(run.output).toContain('Opened: starts when 🍎 iOS arrives from the other job');
    expect(world.service.requests('openBuild')).toEqual([]);
    const joined = sent('joinBuild');
    expect(joined).toMatchObject({ joinKey: 'github:acme/app/123', platform: 'android' });
    expect(joined.buildRunConfig.ios.devices).toHaveLength(1);
    expect(joined.buildRunConfig.ios.s3Key).toBe(NO_APP_BUILD);
  });

  it('the last job prints the row of the whole test as the service started it', async () => {
    const projectRoot = appProject();
    machine();
    gate({ refused: [] });
    const whole = { full: true, capturedStories: 0, storiesInBundle: 5, storyFiles: [STORY_FILE] };
    world.service.answer('joinBuild', {
      build: { index: 7 },
      waitingFor: [],
      startedRun: {
        devices: [ANDROID, IOS].map((device) => ({ ...device, theme: 'light' })),
        capture: [
          { platform: 'android', ...whole },
          { platform: 'ios', ...whole },
        ],
      },
    });

    const run = await runTest({ projectRoot, platform: 'android', runId: '1' });

    expect(run.output).toMatch(/🍎 iOS\s+✔ Arrived from the other job/);
    expect(run.output).toContain('Started: all 5 stories on 2 devices (Pixel 7, iPhone 15)');
    expect(sent('joinBuild').joinKey).toBe('run:1');
  });

  it('a job of another commit is refused', async () => {
    const projectRoot = appProject();
    machine();
    gate({ refused: [] });
    world.service.refuse('joinBuild', {
      errorType: 'resolvers:mutations:joinBuild:joinMismatch',
      message: 'resolvers:mutations:joinBuild:joinMismatch',
    });

    const run = await runTest({ projectRoot, platform: 'android', runId: '1' });

    expect(run.exitCode).toBe(1);
    expect(run.error!.message).toContain('Both jobs of one CI run must build the same commit');
  });

  it('a job with no CI run id warns and runs as a test of its own', async () => {
    const projectRoot = appProject();
    machine();
    gate({ refused: [] });

    const run = await runTest({ projectRoot, platform: 'android' });

    expect(run.error).toBeUndefined();
    expect(run.output).toContain('No CI run ID was found, so this job runs as a test of its own.');
    expect(world.service.requests('joinBuild')).toEqual([]);
    expect(world.service.requests('openBuild')).toHaveLength(1);
  });
});

describe('what a push reports about itself', () => {
  it('how the app build was made, why, its processor types, the CI run and what changed', async () => {
    const projectRoot = appProject({
      config: { devices: [ANDROID] },
    });
    machine();
    gate({
      refused: ['android'],
      storedBuildIndex: { android: 12 },
      storedBase: {
        buildIndex: 12,
        sources: [],
        modules: [{ name: 'react-native-svg', version: '14.0.0' }],
      },
    });
    Object.assign(process.env, GITHUB_JOB);

    await runTest({ projectRoot });

    const { pushFacts } = sent('openBuild');
    expect(pushFacts.ciRun).toEqual({ provider: 'github', runId: 'acme/app/123' });
    expect(pushFacts.platforms.android).toMatchObject({
      madeBy: 'compiled',
      why: 'native-changed',
      storiesInBundle: 3,
      abis: ['arm64-v8a', 'x86_64'],
    });
    expect(pushFacts.platforms.android.nativeChanges).toEqual(
      expect.arrayContaining(['android', 'react-native-svg 14.0.0'])
    );
    expect(pushFacts.platforms.android).not.toHaveProperty('scenesInBundle');

    // The same code pushed again, outside CI: nothing is compiled, and no CI run is named.
    for (const name of Object.keys(GITHUB_JOB)) delete process.env[name];
    await runTest({ projectRoot });

    expect(gradleBuilds()).toHaveLength(1);
    expect(sent('openBuild').pushFacts.platforms.android.madeBy).toBe('build-cache');
    expect(sent('openBuild').pushFacts.ciRun).toBeUndefined();
  });

  it('counts a scene file apart from the story files when it alone changed', async () => {
    const projectRoot = appProject({ config: { devices: [ANDROID] } });
    machine({ moduleMap: moduleMapOf({ [STORY_FILE]: 2, [SCENE_FILE]: 3 }) });
    gate({ refused: [] });
    const captureScope = { full: false, storyFilePaths: [SCENE_FILE] };
    world.service.answer('openBuild', {
      build: { index: 7 },
      buildRun: { config: { android: { captureScope } } },
    });

    const run = await runTest({ projectRoot });

    expect(sent('openBuild').pushFacts.platforms.android).toMatchObject({
      storiesInBundle: 2,
      scenesInBundle: 3,
    });
    expect(run.output).toContain('0 of 2 stories and 3 of 3 scenes');
    expect(run.output).not.toContain('Button');
  });
});

describe('an app of scenes alone', () => {
  it('is pushed, and the result of a waiting run speaks of scenes, never of stories', async () => {
    const projectRoot = appProject({ config: { devices: [ANDROID] } });
    machine({ moduleMap: moduleMapOf({ [SCENE_FILE]: 2 }) });
    gate({ refused: [] });
    world.service.answer('getBuildStatus', {
      runStatus: 'finished',
      platforms: { android: { storiesInBundle: 0, scenesInBundle: 2 } },
      viewStatusesCount: { approved: 0, noChanges: 2, reported: 0, unreviewed: 0 },
    });

    const run = await runTest({ projectRoot, wait: true });

    expect(sent('openBuild').pushFacts.platforms.android).toMatchObject({
      storiesInBundle: 0,
      scenesInBundle: 2,
    });
    expect(run.output).toContain('All scenes passed');
    expect(run.output).not.toContain('stories');
  });
});

/* ========================================================================== */

const GITHUB_JOB = {
  GITHUB_ACTIONS: 'true',
  GITHUB_REPOSITORY: 'acme/app',
  GITHUB_RUN_ID: '123',
};

const PACKAGE_JSON = {
  name: 'my-app',
  main: 'index.js',
  dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
};

/** A React Native project with both native folders and a config; with `git`, committed on `main`. */
function appProject({
  config = {},
  files = {},
  git = false,
}: { config?: object; files?: ProjectFiles; git?: boolean } = {}) {
  return world.project(
    {
      'package.json': PACKAGE_JSON,
      'index.js': '',
      'sherlo.config.json': { devices: [ANDROID, IOS], ...config },
      '.gitignore': 'node_modules\n.sherlo\n',
      [STORY_FILE]: 'export default { component: Button };\n',
      'android/gradle.properties': 'hermesEnabled=true\n',
      'ios/Podfile': 'use_react_native!(:hermes_enabled => true)\n',
      'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
      'node_modules/@sherlo/react-native-storybook/package.json': {
        name: '@sherlo/react-native-storybook',
        version: '2.0.0',
      },
      'node_modules/@sherlo/react-native-storybook/index.js': '',
      ...files,
    },
    { gradlew: true, git }
  );
}

/** A module map of these story and scene files, each with how many stories or scenes it holds. */
function moduleMapOf(counts: Record<string, number>) {
  const files = Object.keys(counts);
  return {
    version: 1,
    header: {},
    moduleHashes: Object.fromEntries(files.map((file) => [file, 'a-hash'])),
    storyClosures: Object.fromEntries(files.map((file) => [file, [file]])),
    storyCounts: counts,
    storyTitles: files.includes(STORY_FILE) ? { [STORY_FILE]: 'Button' } : {},
    sceneIds: Array.from({ length: counts[SCENE_FILE] ?? 0 }, (_, index) => `home--${index}`),
  };
}

/** Java, Gradle and the project's bundler, as a machine that can build Android has them. */
function machine({
  moduleMap = moduleMapOf({ [STORY_FILE]: 3 }),
  alsoWrites = [],
}: { moduleMap?: object; alsoWrites?: { path: string; content: string }[] } = {}) {
  const javaHome = path.join(world.root, 'jdk');
  process.env.JAVA_HOME = javaHome;
  world.programs.placeIn(path.join(javaHome, 'bin'), 'java');
  world.programs.on('java', { stderr: 'openjdk version "17.0.1"' });
  world.programs.on('gradlew', {
    writes: [
      {
        path: `${APK_FOLDER}/output-metadata.json`,
        content: JSON.stringify({ elements: [{ outputFile: 'app-release.apk' }] }),
      },
      { path: `${APK_FOLDER}/app-release.apk`, content: apk, base64: true },
      ...alsoWrites,
    ],
  });
  world.programs.on('npx', {
    argsInclude: ['react-native bundle'],
    writes: [
      { afterFlag: '--bundle-output', content: '// the bundle\n'.padEnd(20_000) },
      { afterFlag: '--assets-dest', path: 'logo.png', content: 'a picture' },
      {
        path: 'node_modules/.cache/sherlo/module-manifest.json',
        content: JSON.stringify(moduleMap),
      },
    ],
  });
}

/** Where the service takes each file, and the test it opens. */
function answerAsTheService() {
  const slot = (name: string) => ({ s3Key: name, url: world.service.uploadUrl(name) });
  const slots = (platform: Platform) =>
    Object.fromEntries(
      ['jsBundle', 'assets', 'manifest', 'phoneSide'].map((file) => [
        file,
        slot(`${platform}/${file}`),
      ])
    );
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: { android: slots('android'), ios: slots('ios') },
  });
  world.service.answer('getNextBuildInfo', (variables) => ({
    nextBuildIndex: 13,
    binariesInfo: Object.fromEntries(
      Object.entries(variables.binaryHashes as Record<string, string>).map(([platform, hash]) => [
        platform,
        { hash, ...slot(`${platform}/app`) },
      ])
    ),
  }));
  world.service.answer('openBuild', { build: { index: 13 }, buildRun: { config: {} } });
}

/** The service's answer about each platform: JavaScript alone is enough unless it is refused. */
function gate({
  refused,
  storedBuildIndex = {},
  storedBase,
  onceTheBundleIsSeen = false,
}: {
  refused: Platform[];
  storedBuildIndex?: Partial<Record<Platform, number>>;
  storedBase?: object;
  /** The first question, asked before any bundle, is answered as if nothing were refused. */
  onceTheBundleIsSeen?: boolean;
}) {
  let asked = 0;
  world.service.answer('checkStagedGate', (variables) => {
    const platform = variables.platform as Platform;
    const isRefused = refused.includes(platform) && (!onceTheBundleIsSeen || ++asked > 1);
    return {
      outcome: isRefused ? 'full-build-needed' : 'fast',
      diff: [],
      storedBuildIndex: storedBuildIndex[platform] ?? (isRefused ? undefined : 3),
      storedBase: isRefused ? storedBase : undefined,
    };
  });
}

/** `sherlo test`, as a CI job runs it: with the project token. */
function runTest(options: { projectRoot: string; [option: string]: unknown }) {
  process.env.SHERLO_TOKEN = PROJECT_TOKEN;
  return world.run(() => sherloTest(options as never));
}

const gradleBuilds = () =>
  world.programs.calls('gradlew').filter(({ args }) => args.includes('-I'));
/** What the service was told by the latest call of this operation. */
const sent = (operation: string): Record<string, any> =>
  world.service.requests(operation).at(-1)!.variables;
const uploadedNames = () => world.service.uploads.map(({ name }) => name);
