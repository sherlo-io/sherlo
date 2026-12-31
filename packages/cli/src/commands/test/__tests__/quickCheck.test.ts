/**
 * WHAT A STARTED TEST SAYS IT RUNS: the wait for the server's quick check, and the row the test
 * starts on, counting the stories and scenes it captures.
 *
 * `sherlo test` runs for real over a project folder, against the faked outside world
 * (`src/__tests__/outsideWorld`): the bundler and the service are what a case answers for.
 */
import { SIM_WORLD_VERSION } from '@sherlo/api-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import {
  SIM_MODULE_FILE_SUFFIX,
  SIM_WORLD_CONFIG_FILENAME,
  formatSimModuleFile,
  formatSimWorldConfig,
  test as sherloTest,
} from '..';
import type { BuildStatus } from '../../../helpers';
import { quickCheckClearedEveryStory } from '../waitForQuickCheck';

// No project here is a git repository, so git is not started to say so.
vi.mock('child_process', async (load) =>
  (await import('../../../__tests__/outsideWorld/gitOutsideRepository')).withoutGitStarts(load)
);

const PROJECT_TOKEN = 'posetokenposetokenposetokenpose1tm0000017';
const ANDROID = { id: 'pixel.7', osVersion: '14' };
const IOS = { id: 'iphone.15', osVersion: '17' };
const STORY_FILE = 'src/Button.stories.tsx';
const WAITING_WORDS = 'Checking which stories may look different';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});
afterEach(() => world.close());

describe('the CLI waits for a quick check only as long as it should', () => {
  const running = { quickCheck: 'RUNNING' };
  const finished = {
    quickCheck: 'FINISHED',
    full: false,
    storiesChecked: 3,
    storiesCaptured: 2,
    storiesReused: 1,
  };

  it.each([
    {
      name: 'it asks until no platform is running one, and the finished numbers win',
      asks: 3,
      answers: [
        [running, running],
        [finished, running],
        [finished, finished],
      ],
      row: 'Started: 2 of 3 stories on 2 devices',
    },
    {
      name: 'it stops at the time limit',
      asks: 40,
      answers: [[running, running]],
      row: 'Started: all 3 stories on 2 devices',
    },
    {
      name: 'a failed read ends the wait on the last answer',
      asks: 2,
      answers: [[finished, running], 'refused'],
      row: 'Started: 🤖 Android 2 of 3 stories, 🍎 iOS all 3 stories',
    },
  ])('$name', async ({ answers, asks, row }) => {
    openAnswers({ quickCheck: 'RUNNING' });
    let asked = 0;
    world.service.answer('getBuildStatus', () => {
      const answer = answers[Math.min(asked++, answers.length - 1)];
      if (typeof answer === 'string') throw new Error(answer);
      const [android, ios] = answer;
      return {
        runStatus: 'inProgress',
        platforms: { android: { capture: android }, ios: { capture: ios } },
      };
    });
    world.clock.freeze('2026-03-01T12:00:00Z');

    const run = await world.clock.passWaits(runTest({ projectRoot: simWorld() }));

    expect(run.error).toBeUndefined();
    expect(asked).toBe(asks);
    // One waiting line however long the wait is.
    expect(run.output.split(WAITING_WORDS)).toHaveLength(2);
    expect(run.output).toContain(row);
  });

  it.each([
    ['one the server says is not needed', 'NOT_NEEDED'],
    ['an answer that names none', undefined],
  ])('it neither waits nor asks for %s', async (_case, quickCheck) => {
    openAnswers({ quickCheck });

    const run = await runTest({ projectRoot: simWorld() });

    expect(run.error).toBeUndefined();
    expect(run.output).not.toContain(WAITING_WORDS);
    expect(world.service.requests('getBuildStatus')).toEqual([]);
  });

  it.each([
    { name: 'a platform it was not asked for changes nothing', ios: null, cleared: true },
    { name: 'an unfinished platform holds it', ios: { capture: running }, cleared: false },
  ])('every story counts as cleared: $name', ({ ios, cleared }) => {
    const android = { capture: { ...finished, storiesCaptured: 0 } };

    expect(quickCheckClearedEveryStory(answerOf({ android, ios, web: null }))).toBe(cleared);
  });

  it('a test with no platform is not cleared', () => {
    expect(quickCheckClearedEveryStory(answerOf({ android: null, ios: null }))).toBe(false);
  });

  function answerOf(platforms: object): BuildStatus {
    return { runStatus: 'inProgress', platforms } as unknown as BuildStatus;
  }
});

describe('each platform row says what was started', () => {
  const stories = { 'src/Two.stories.tsx': 2, 'src/Rest.stories.tsx': 20 };
  const two = { full: false, storyFilePaths: ['src/Two.stories.tsx'] };
  const all = { full: true, storyFilePaths: [] };
  const started = 'Test 7      ✔ Started: ';

  it.each([
    ['every story', all, undefined, `${started}all 22 stories on 1 device`],
    [
      'every story for one reason',
      all,
      'a native file changed',
      `${started}all 22 stories on 1 device (Pixel 7), a native file changed`,
    ],
    ['some stories', two, 'a story changed', `${started}2 of 22 stories on 1 device (Pixel 7)\n`],
    [
      'no story',
      { full: false, storyFilePaths: [] },
      undefined,
      `${started}0 of 22 stories on 1 device`,
    ],
    ['no capture decision', undefined, undefined, `${started}on 1 device`],
  ])('%s', async (_case, captureScope, reason, row) => {
    openAnswers({ android: captureScope, reason });

    const run = await push(stories);

    expect(run.error).toBeUndefined();
    expect(run.output).toContain(row);
    expect(run.output).not.toContain('Branching is off');
  });

  it('platforms that differ each say their own', async () => {
    openAnswers({ android: two, ios: all });

    const run = await push(stories, { devices: [ANDROID, IOS] });

    expect(run.output).toContain(
      `${started}🤖 Android 2 of 22 stories, 🍎 iOS all 22 stories, on 2 devices`
    );
  });

  it('a quick check that failed with no numbers keeps the count of the open answer', async () => {
    openAnswers({ android: two, quickCheck: 'RUNNING' });
    world.service.answer('getBuildStatus', {
      runStatus: 'inProgress',
      platforms: {
        android: {
          capture: {
            quickCheck: 'FAILED',
            full: false,
            storiesChecked: null,
            storiesCaptured: null,
          },
        },
      },
    });
    world.clock.freeze('2026-03-01T12:00:00Z');

    const run = await world.clock.passWaits(push(stories));

    expect(run.error).toBeUndefined();
    expect(run.output).toContain(`${started}2 of 22 stories on 1 device`);
  });

  it('the default wait is ten seconds for each picture of the plan on each device', async () => {
    openAnswers({
      android: { full: false, storyFilePaths: ['src/Big.stories.tsx', 'src/a.scenes.tsx'] },
      ios: all,
    });
    world.service.answer('getBuildStatus', {
      runStatus: 'finished',
      viewStatusesCount: {
        approved: 0,
        noChanges: 680,
        rejected: 0,
        reported: 0,
        unreviewed: 0,
        error: 0,
      },
    });

    const run = await push(
      { 'src/Big.stories.tsx': 300, 'src/Rest.stories.tsx': 20, 'src/a.scenes.tsx': 30 },
      { devices: [ANDROID, IOS], wait: true }
    );

    // Android takes 330 of the 350 screens, iOS all of them: 680 pictures.
    expect(run.output).toContain('(up to 114 min)');
  });

  it('a project with no main branch is warned, and the row drops the reason', async () => {
    openAnswers({ android: all, reason: 'no main branch is set' });

    const run = await push(stories);

    expect(run.output).toContain('! Branching is off: this project has no main branch.');
    expect(run.output).toContain('/project?t=tm000001&p=7');
    expect(run.output).toContain(`${started}all 22 stories on 1 device (Pixel 7)\n`);
  });

  it.each([
    ['--include a subset', ['Two']],
    ['--include nothing', ['No such story']],
  ])('the count is of the capture, with %s', async (_case, include) => {
    openAnswers({ android: two });

    const run = await push(stories, { include });

    expect(run.output).toContain(`${started}2 of 22 stories`);
  });
});

describe('a started row counts stories and scenes', () => {
  const scenes = (files: string[]) => ({ full: false, storyFilePaths: files });

  it.each([
    ['0 of 6 scenes', { 'src/a.scenes.tsx': 6 }, scenes([])],
    [
      '3 of 5 scenes',
      { 'src/a.scenes.tsx': 3, 'src/b.scenes.tsx': 2 },
      scenes(['src/a.scenes.tsx']),
    ],
    [
      '4 of 4 stories and 3 of 3 scenes',
      { 'src/Home.stories.tsx': 4, 'src/a.scenes.tsx': 3 },
      scenes(['src/Home.stories.tsx', 'src/a.scenes.tsx']),
    ],
  ])('%s', async (row, files, captureScope) => {
    openAnswers({ android: captureScope });

    const run = await push(files as Record<string, number>);

    expect(run.error).toBeUndefined();
    expect(run.output).toContain(`Started: ${row} on 1 device`);
  });
});

/* ========================================================================== */

/** The open answer of test 7: what each platform captures, and the state of its quick check. */
function openAnswers({
  android,
  ios,
  reason,
  quickCheck,
}: {
  android?: object;
  ios?: object;
  reason?: string;
  quickCheck?: string;
}) {
  const bothFull = { full: true, storyFilePaths: [] };
  const isSimulated = !android && !ios && !reason;
  const config =
    isSimulated && quickCheck ? { android: bothFull, ios: bothFull } : { android, ios };
  world.service.answer('openBuild', {
    build: {
      index: 7,
      diffScopeInfo: {
        isFullCapture: false,
        platforms: { android: { reason, quickCheck }, ios: { reason, quickCheck } },
      },
    },
    buildRun: {
      config: Object.fromEntries(
        Object.entries(config)
          .filter(([, captureScope]) => captureScope)
          .map(([platform, captureScope]) => [platform, { devices: [], captureScope }])
      ),
    },
  });
}

/** `sherlo test` in a project, as a CI job runs it: with the project token. */
function runTest(options: { projectRoot: string; [option: string]: unknown }) {
  process.env.SHERLO_TOKEN = PROJECT_TOKEN;
  const slots = (platform: string) =>
    Object.fromEntries(
      ['jsBundle', 'assets', 'manifest', 'phoneSide'].map((slot) => [
        slot,
        { s3Key: `${platform}/${slot}`, url: world.service.uploadUrl(`${platform}/${slot}`) },
      ])
    );
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: { android: slots('android'), ios: slots('ios') },
  });

  return world.run(() => sherloTest(options as never));
}

/** A simulated world of one file of three stories, on both platforms. */
function simWorld() {
  return world.project({
    'sherlo.config.json': { devices: [ANDROID, IOS], simulation: 'sim' },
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
  });
}

/**
 * A push of JavaScript alone over an app build Sherlo already holds. `files` names each story and
 * scene file of the bundle with how many it holds.
 */
function push(
  files: Record<string, number>,
  {
    devices = [ANDROID],
    include,
    wait,
  }: { devices?: object[]; include?: string[]; wait?: boolean } = {}
) {
  world.service.answer('checkStagedGate', { outcome: 'fast', diff: [], storedBuildIndex: 3 });
  const names = Object.keys(files);
  const storyFiles = names.filter((name) => name.includes('.stories.'));
  const sceneCount = names
    .filter((name) => name.includes('.scenes.'))
    .reduce((total, name) => total + files[name], 0);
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
          moduleHashes: Object.fromEntries(names.map((name) => [name, 'a-hash'])),
          storyClosures: Object.fromEntries(names.map((name) => [name, [name]])),
          storyCounts: files,
          storyTitles: Object.fromEntries(storyFiles.map((name) => [name, name])),
          sceneIds: Array.from({ length: sceneCount }, (_, index) => `scene-${index}`),
        }),
      },
    ],
  });
  const projectRoot = world.project({
    'package.json': {
      name: 'my-app',
      main: 'index.js',
      dependencies: { 'react-native': '0.76.0', '@sherlo/react-native-storybook': '2.0.0' },
    },
    'index.js': '',
    'sherlo.config.json': { devices },
    '.gitignore': 'node_modules\n.sherlo\n',
    'android/gradle.properties': 'hermesEnabled=true\n',
    'ios/Podfile': '',
    'node_modules/react-native/package.json': { name: 'react-native', version: '0.76.0' },
    'node_modules/@sherlo/react-native-storybook/package.json': {
      name: '@sherlo/react-native-storybook',
      version: '2.0.0',
    },
    'node_modules/@sherlo/react-native-storybook/index.js': '',
  });

  return runTest({ projectRoot, include, wait });
}
