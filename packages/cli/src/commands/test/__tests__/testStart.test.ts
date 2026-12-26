/**
 * STARTING A TEST: what `sherlo test` refuses, skips and prints between the config it reads and the
 * test it opens.
 *
 * The command runs for real over a project folder, against the faked outside world
 * (`src/__tests__/outsideWorld`): the bundler and the service are what a case answers for.
 */
import { SIM_WORLD_VERSION } from '@sherlo/api-types';
import { setTimeout as realPause } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import type { ProjectFiles } from '../../../__tests__/outsideWorld/project';
import start from '../../../start';
import {
  SIM_MODULE_FILE_SUFFIX,
  SIM_WORLD_CONFIG_FILENAME,
  formatSimModuleFile,
  formatSimWorldConfig,
  test as sherloTest,
} from '..';

// Most projects here are no git repository, so git is not started to say so.
vi.mock('../../../helpers/runShellCommand/executeCommand', async (load) =>
  (await import('../../../__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
);

const PROJECT_TOKEN = 'posetokenposetokenposetokenpose1tm0000017';
const ANDROID = { id: 'pixel.7', osVersion: '14' };
const IOS = { id: 'iphone.15', osVersion: '17' };
const STORY_FILE = 'src/Button.stories.tsx';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

describe('a simulated world is refused with a bundle folder', () => {
  it.each([
    ['--bundle-dir', { bundleDir: 'bundles' }],
    ['--emit-bundle-dir', { emitBundleDir: 'bundles' }],
  ])('%s runs no bundler in a simulated run', async (flag, options) => {
    const projectRoot = world.project(simProject([ANDROID]));

    const run = await runTest({ projectRoot, ...options });

    expect(run.error!.message).toContain(flag);
    expect(run.error!.message).toContain('runs no bundler');
    expect(world.service.requests('openBuild')).toEqual([]);
  });
});

describe('a platform with no device in the config is skipped with no call', () => {
  it.each([
    ['ios', ANDROID, 'Skipped: sherlo.config.json lists no iOS device'],
    ['android', IOS, 'Skipped: sherlo.config.json lists no Android device'],
  ])('a --platform %s job ends green on one row, before any login', async (platform, only, row) => {
    const projectRoot = world.project({ 'sherlo.config.json': { devices: [only] } });

    // No token and no saved login: a job that asked for one would fail.
    const run = await world.run(() => sherloTest({ projectRoot, platform } as never));

    expect(run.exitCode).toBe(0);
    expect(run.value).toEqual({ url: '' });
    expect(run.output.trim().split('\n')).toHaveLength(1);
    expect(run.output).toContain(row);
    expect(world.service.requests('openBuild')).toEqual([]);
  });
});

it('a config without devices is refused', async () => {
  const projectRoot = world.project({ 'sherlo.config.json': { devices: [] } });

  const run = await runTest({ projectRoot, platform: 'ios' });

  expect(run.exitCode).toBe(1);
  expect(run.output).not.toContain('Skipped');
  expect(run.error!.message).toContain('devices');
  expect(world.service.requests('openBuild')).toEqual([]);
});

describe('a device list that leaves a platform empty says it is skipped', () => {
  it.each([
    ['ios', ANDROID, 'Skipped: --devices lists no iOS device'],
    ['android', IOS, 'Skipped: --devices lists no Android device'],
  ])('a --platform %s job given only the other phone', async (platform, phone, row) => {
    const projectRoot = world.project({ 'sherlo.config.json': { devices: [ANDROID, IOS] } });

    const run = await runTest({ projectRoot, platform, devices: JSON.stringify([phone]) });

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain(row);
  });
});

describe('the run reads Finished or Started as the server leaves it', () => {
  it.each([
    ['every story cleared, the test closed', 0, ['finished'], 'Finished: nothing to capture'],
    [
      'every story cleared, the test closed some asks later',
      0,
      ['inProgress', 'inProgress', 'finished'],
      'Finished: nothing to capture',
    ],
    ['every story cleared, the test left open', 0, ['inProgress'], 'Started'],
    ['a story left to capture', 2, ['inProgress'], 'Started'],
  ])('%s', async (_case, storiesCaptured, states, verdict) => {
    let asked = 0;
    const capture = {
      quickCheck: 'FINISHED',
      full: false,
      reason: 'src/analytics.ts changed',
      storyFiles: [],
      storiesChecked: 3,
      storiesCaptured,
      storiesReused: 3 - storiesCaptured,
      storiesLookDifferent: 0,
      storiesCouldNotBeChecked: 0,
    };
    world.service.answer('openBuild', {
      build: { index: 7, diffScopeInfo: { platforms: { android: { quickCheck: 'RUNNING' } } } },
      buildRun: { config: {} },
    });
    world.service.answer('getBuildStatus', () => ({
      runStatus: states[Math.min(asked++, states.length - 1)],
      platforms: { android: { capture }, ios: { capture } },
      diffScopeInfo: {
        capturedSnapshotCount: 0,
        inheritedSnapshotCount: 3,
        platforms: { android: { reason: 'no change reaches any story' } },
      },
    }));
    world.clock.freeze('2026-03-01T12:00:00Z');

    const run = await passWaits(runTest({ projectRoot: simWorldWith([ANDROID, IOS]) }));

    expect(run.error).toBeUndefined();
    expect(run.output).toContain(`Test 7      ✔ ${verdict}`);
    // A test with nothing to test says what was checked and why.
    const nothingToTest = verdict !== 'Started';
    expect(run.output.includes('3 checked, after src/analytics.ts changed')).toBe(nothingToTest);
    expect(run.output.includes('3 reuse their last picture, no devices started')).toBe(
      nothingToTest
    );
  });
});

it('an open the server fails ends the run with its words', async () => {
  world.service.refuse('openBuild', { errorType: 'InternalError', message: 'the store is down' });

  const run = await runTest({ projectRoot: simWorldWith([ANDROID]) });

  expect(run.exitCode).not.toBe(0);
  expect(run.error!.message).toContain('the store is down');
  expect(run.output).not.toContain('Started');
});

describe('a server that cannot send JS only links the reason when there is one', () => {
  const REASON = 'no change reaches any story';
  const bypassed = { capturedSnapshotCount: 0, inheritedSnapshotCount: 5 };

  it.each([
    { wait: false, reason: REASON, unreviewed: 0, linked: false },
    { wait: false, reason: REASON, unreviewed: 1, linked: true },
    { wait: false, reason: undefined, unreviewed: 0, linked: true },
    { wait: true, reason: REASON, unreviewed: 0, linked: false },
    { wait: true, reason: REASON, unreviewed: 1, linked: true },
  ])(
    'a test closed at open, --wait $wait, reason $reason, $unreviewed waiting: link $linked',
    async ({ wait, reason, unreviewed, linked }) => {
      world.service.answer('openBuild', {
        build: { index: 7, diffScopeInfo: bypassed },
        buildRun: { config: {} },
      });
      world.service.answer('getBuildStatus', {
        runStatus: 'finished',
        diffScopeInfo: { ...bypassed, platforms: { android: { reason } } },
        viewStatusesCount: {
          approved: 0,
          noChanges: 5,
          rejected: 0,
          reported: 0,
          unreviewed,
          error: 0,
        },
      });

      const run = await runTest({ projectRoot: simWorldWith([ANDROID]), wait });

      expect(run.output.includes('🔗 Review:')).toBe(linked);
      // A waiting run with a story to review reads on as any other finished test.
      if (reason && !(wait && unreviewed > 0)) {
        expect(run.output).toContain('Finished: nothing to test');
      }
    }
  );
});

it('a first push sends no story file list', async () => {
  world.service.answer('openBuild', { build: { index: 1 }, buildRun: { config: {} } });

  const run = await runTest({ projectRoot: simWorldWith([ANDROID]) });

  expect(run.error).toBeUndefined();
  const [{ variables }] = world.service.requests('openBuild');
  expect(variables).not.toHaveProperty('firstLook');
  expect(variables.pushFacts.platforms.android.storiesInBundle).toBe(3);
});

it('a simulated run prints what a push prints', async () => {
  world.service.answer('checkStagedGate', { outcome: 'fast', diff: [], storedBuildIndex: 3 });
  world.service.answer('openBuild', {
    build: { index: 7, diffScopeInfo: { isFullCapture: false } },
    buildRun: {
      config: {
        android: { devices: [], captureScope: { full: false, storyFilePaths: [STORY_FILE] } },
      },
    },
  });
  bundlerMakesTheStoryFile();

  const pushed = await runTest({
    projectRoot: world.project(pushProject([ANDROID]), { git: true }),
  });
  const simulated = await runTest({ projectRoot: simWorldWith([ANDROID]) });

  expect(pushed.error).toBeUndefined();
  expect(simulated.error).toBeUndefined();
  const fromTheTestRow = (output: string) => output.slice(output.indexOf('Test 7'));
  expect(fromTheTestRow(pushed.output)).toContain('🔗 Review:');
  expect(fromTheTestRow(simulated.output)).toBe(fromTheTestRow(pushed.output));
});

it("a split run's job names every device", async () => {
  world.service.answer('joinBuild', { build: { index: 7 }, waitingFor: ['ios'] });

  const run = await runTest({
    projectRoot: simWorldWith([ANDROID, IOS]),
    platform: 'android',
    runId: 'one-ci-run',
  });

  expect(run.error).toBeUndefined();
  const { buildRunConfig } = world.service.requests('joinBuild')[0].variables;
  expect(buildRunConfig.android.devices).toMatchObject([{ id: ANDROID.id }]);
  expect(buildRunConfig.ios.devices).toMatchObject([{ id: IOS.id }]);
});

it('a test of its own for one platform names only that platform', async () => {
  world.service.answer('openBuild', { build: { index: 1 }, buildRun: { config: {} } });

  const run = await runTest({ projectRoot: simWorldWith([ANDROID, IOS]), platform: 'android' });

  expect(run.error).toBeUndefined();
  const { buildRunConfig } = world.service.requests('openBuild')[0].variables;
  expect(buildRunConfig.android.devices).toMatchObject([{ id: ANDROID.id }]);
  expect(buildRunConfig.ios).toBeUndefined();
});

it('a Sherlo 2 app path is refused, naming what to run instead', async () => {
  world.project();
  const argv = process.argv;
  process.argv = ['node', 'sherlo', 'test', '--android', 'app.apk'];

  const run = await world.run(() => start()).finally(() => (process.argv = argv));

  expect(run.exitCode).toBe(1);
  expect(run.output).toContain('`--android` or `--ios`');
  expect(run.output).toContain('npx sherlo test');
  expect(run.output).toContain('npx sherlo build');
  expect(run.output).toContain('build.android.command');
});

/* ========================================================================== */

/** `sherlo test` in a project, as a CI job runs it: with the project token. */
function runTest(options: { projectRoot: string; [option: string]: unknown }) {
  process.env.SHERLO_TOKEN = PROJECT_TOKEN;
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: { android: uploadSlots('android'), ios: uploadSlots('ios') },
  });

  return world.run(() => sherloTest(options as never));
}

const uploadSlots = (platform: string) =>
  Object.fromEntries(
    ['jsBundle', 'assets', 'manifest', 'phoneSide'].map((slot) => [
      slot,
      { s3Key: `${platform}/${slot}`, url: world.service.uploadUrl(`${platform}/${slot}`) },
    ])
  );

/**
 * Moves the frozen clock through the run's waits, pausing for real between steps: a request on its
 * way to the service gets the time to arrive before its own time limit passes.
 */
async function passWaits<Value>(running: Promise<Value>): Promise<Value> {
  let ended = false;
  const markEnded = () => (ended = true);
  running.then(markEnded, markEnded);
  while (!ended) {
    await realPause(10);
    await world.clock.advance(1000);
  }
  return running;
}

/** A project whose config declares a simulated world holding one file of three stories. */
function simProject(devices: object[]): ProjectFiles {
  return {
    'sherlo.config.json': { devices, simulation: 'sim' },
    [`sim/${SIM_WORLD_CONFIG_FILENAME}`]: formatSimWorldConfig({
      simVersion: SIM_WORLD_VERSION,
      run: { outcome: 'ok' },
    }),
    [`sim/${STORY_FILE}${SIM_MODULE_FILE_SUFFIX}`]: formatSimModuleFile({
      path: STORY_FILE,
      content: 'the button stories',
      imports: [],
      stories: [1, 2, 3].map((number) => ({
        id: `button--${number}`,
        title: 'Button',
        render: { text: 'Button', bg: '#ffffff' },
      })),
    }),
  };
}

const simWorldWith = (devices: object[]) => world.project(simProject(devices));

/** A React Native project Sherlo already holds an app build of. */
function pushProject(devices: object[]): ProjectFiles {
  return {
    'package.json': {
      name: 'my-app',
      main: 'index.js',
      dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
    },
    'index.js': '',
    'sherlo.config.json': { devices },
    '.gitignore': 'node_modules\n.sherlo\n',
    [STORY_FILE]: 'export default { component: Button };\n',
    'android/gradle.properties': 'hermesEnabled=true\n',
    'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
    'node_modules/@sherlo/react-native-storybook/package.json': {
      name: '@sherlo/react-native-storybook',
      version: '2.0.0',
    },
    'node_modules/@sherlo/react-native-storybook/index.js': '',
  };
}

function bundlerMakesTheStoryFile() {
  world.programs.on('npx', {
    argsInclude: ['react-native bundle'],
    writes: [
      { afterFlag: '--bundle-output', content: '// the bundle\n'.padEnd(20_000) },
      { afterFlag: '--assets-dest', path: 'logo.png', content: 'a picture' },
      {
        path: 'node_modules/.cache/sherlo/module-manifest.json',
        content: JSON.stringify({
          version: 1,
          header: {},
          moduleHashes: { [STORY_FILE]: 'a-hash' },
          storyClosures: { [STORY_FILE]: [STORY_FILE] },
          storyCounts: { [STORY_FILE]: 3 },
          storyTitles: { [STORY_FILE]: 'Button' },
        }),
      },
    ],
  });
}
