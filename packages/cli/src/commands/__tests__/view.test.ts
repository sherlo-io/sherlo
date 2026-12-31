/**
 * `sherlo view [n]`: which test it reads, what it prints of it and how it exits.
 *
 * The command runs for real in a project of its own, against the faked outside world.
 */
import { PROJECT_API_TOKEN_LENGTH } from '@sherlo/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import view from '../view';

const TOKEN = `${'s'.repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
const DEVICES = [{ id: 'pixel.7', osVersion: '14' }];
const FINISHED = {
  runStatus: 'finished',
  viewStatusesCount: { approved: 0, noChanges: 44, reported: 0, unreviewed: 0 },
};
const DEVICE = { device: 'iphone.15', osVersion: '17' };
const TEST_DEVICES = [{ id: 'iphone.15', platform: 'ios' }];
const NO_PICTURE = [
  { kind: 'story', storyName: 'Profile', ...DEVICE, reason: 'no answer in time' },
  { kind: 'scene', storyName: 'Feed - Home', ...DEVICE, reason: 'never settled' },
];

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.project({ 'sherlo.config.json': { devices: DEVICES } });
  process.env.SHERLO_TOKEN = TOKEN;
  world.service.answer('getBuildStatus', FINISHED);
});
afterEach(() => world.close());

/** `npx sherlo view <argument>`. */
function runView(argument: string | undefined, options: Record<string, unknown> = {}) {
  return world.run(() => view(argument, options as never));
}

/** `npx sherlo view <argument> --wait`, with the clock moved by the test. */
function viewAndWait(options: Record<string, unknown> = {}) {
  world.clock.freeze('2026-01-15T12:00:00Z');
  return world.run(() => world.clock.passUntil(view('7', { wait: true, ...options } as never)));
}

/** `npx sherlo view --wait` with no number. */
function viewNewestAndWait(options: Record<string, unknown>) {
  world.clock.freeze('2026-01-15T12:00:00Z');
  return world.run(() =>
    world.clock.passUntil(view(undefined, { wait: true, ...options } as never))
  );
}

const reads = () => world.service.requests('getBuildStatus');

it('a bad or unknown test number is refused', async () => {
  for (const argument of ['abc', '0', '-3', '2.5', '']) {
    const { error } = await runView(argument);
    expect.soft(error?.message, argument).toContain(`\`${argument}\` is not a test number.`);
  }
  expect(reads()).toHaveLength(0);

  await runView('7');
  expect(reads()[0].variables).toEqual({ index: 7, projectIndex: 7, teamId: 'tm000001' });

  world.service.answer('getBuildStatus', null);
  expect((await runView('99')).error?.message).toContain('Test 99 does not exist in this project.');

  world.service.refuse('getBuildStatus', { errorType: 'Unauthorized', message: 'no' });
  const refused = await runView('7');
  expect(refused.error?.message).toContain('Authentication failed');
  expect(refused.exitCode).not.toBe(0);
});

it('without a number the newest test is read and named', async () => {
  world.service.answer('getNewestBuild', { buildIndex: 12, olderBuildsNotSearched: false });
  world.service.answer('getBuildStatus', {
    ...FINISHED,
    gitInfo: { branchName: 'feature/a', commitHash: 'abc', isDirty: false },
  });

  const run = await runView(undefined);
  expect(run.output).toContain('Newest test of the project: Test 12, on branch feature/a');
  expect(run.output).toContain('b=12');
  expect(reads()[0].variables).toMatchObject({ index: 12 });

  const byBranch = await runView(undefined, { branch: 'feature/a', json: true });
  expect(JSON.parse(byBranch.output)).toMatchObject({
    buildIndex: 12,
    newest: { branch: 'feature/a', url: expect.stringContaining('b=12') },
  });
  expect(world.service.requests('getNewestBuild')[1].variables).toMatchObject({
    branchName: 'feature/a',
  });

  const waited = await viewNewestAndWait({ branch: 'feature/a' });
  expect(waited.output).toContain('Newest test on branch feature/a: Test 12');
  expect(waited.exitCode).toBe(0);
});

it('no test to pick, or a number beside --branch, is refused', async () => {
  const both = await runView('7', { branch: 'main' });
  expect(both.error?.message).toContain('not both');
  expect(world.service.requests()).toHaveLength(0);

  world.service.answer('getNewestBuild', { buildIndex: null, olderBuildsNotSearched: false });
  const none = await runView(undefined, { branch: 'gone' });
  expect(none.error?.message).toContain('This project has no test from branch `gone`.');
  expect(none.exitCode).not.toBe(0);

  world.service.answer('getNewestBuild', { buildIndex: null, olderBuildsNotSearched: true });
  const tooOld = await runView(undefined, { branch: 'old' });
  expect(tooOld.error?.message).toContain('older tests were not searched');
  expect(reads()).toHaveLength(0);
});

it('a service without the lookup asks for the number', async () => {
  const refusals = [
    { errorType: '', message: "Validation error of type FieldUndefined: Field 'getNewestBuild'" },
    { errorType: 'Unauthorized', message: 'no' },
  ];
  for (const refusal of refusals) {
    world.service.refuse('getNewestBuild', refusal);
    const { error } = await runView(undefined);
    expect.soft(error?.message).toContain("Give the test's number");
    expect.soft(error?.message).not.toContain('GraphQL');
  }

  // A bad token is still a bad token.
  world.service.refuse('getBuildStatus', { errorType: 'Unauthorized', message: 'no' });
  expect((await runView(undefined)).error?.message).toContain('Authentication failed');
});

it('a logged in user reads the project in the config', async () => {
  delete process.env.SHERLO_TOKEN;
  const token = 'sht_viewlogintoken0000000000000000';
  world.savedLogins({ [world.service.url]: { email: 'anna@example.com', token } });
  world.project({ 'sherlo.config.json': { projectId: 'k3j9x2ab/4', devices: DEVICES } });

  const run = await runView('7');

  expect(run.error).toBeUndefined();
  expect(reads()[0].variables).toEqual({ index: 7, projectIndex: 4, teamId: 'k3j9x2ab' });
  expect(reads()[0].headers.authorization).toContain(token);

  world.service.refuse('getBuildStatus', { errorType: 'Unauthorized', message: 'spent' });
  expect((await runView('7')).error?.message).toContain('npx sherlo login');
});

it('the exit code follows the verdict only with --wait', async () => {
  const counts = (unreviewed: number, reported: number) => ({
    runStatus: 'finished',
    viewStatusesCount: { approved: 0, noChanges: 1, reported, unreviewed },
  });
  const rows: [object, number][] = [
    [FINISHED, 0],
    [counts(2, 0), 4],
    [counts(0, 1), 1],
    [{ runStatus: 'error', runError: 'system' }, 2],
  ];

  for (const [test, code] of rows) {
    world.service.answer('getBuildStatus', test);
    expect((await runView('7')).exitCode, 'a read reports, it does not gate').toBe(0);
    expect((await viewAndWait()).exitCode).toBe(code);
  }

  world.service.answer('getBuildStatus', FINISHED);
  expect((await viewAndWait({ waitTimeout: '10' })).output).toContain('(up to 10 min)');
  const unusable = await viewAndWait({ waitTimeout: 'soon' });
  expect(unusable.output).toContain('(up to 45 min)');
  expect(unusable.exitCode).toBe(0);

  // A test that is not there yet is waited for, not refused.
  let missing = 2;
  world.service.answer('getBuildStatus', () => (missing-- > 0 ? null : FINISHED));
  expect((await viewAndWait()).exitCode).toBe(0);

  world.service.answer('getBuildStatus', null);
  const never = await viewAndWait({ waitTimeout: '1' });
  expect(never.exitCode).toBe(3);
  expect(never.output).toMatch(/not found/i);

  const neverAsJson = await viewAndWait({ waitTimeout: '1', json: true });
  expect(neverAsJson.exitCode).toBe(3);
  expect(neverAsJson.output).toBe('');
});

it('--json --wait prints one whole record', async () => {
  for (const [unreviewed, code] of [
    [0, 0],
    [1, 4],
  ]) {
    world.service.answer('getBuildStatus', {
      ...FINISHED,
      viewStatusesCount: { approved: 0, noChanges: 44, reported: 0, unreviewed },
    });
    const run = await viewAndWait({ json: true });

    expect(run.exitCode).toBe(code);
    expect(JSON.parse(run.output)).toMatchObject({ runStatus: 'finished', buildIndex: 7 });
  }
  world.clock.freeze('2026-01-15T12:00:00Z');

  // A record larger than a pipe's buffer, into a pipe that takes its bytes later.
  const stories = Array.from({ length: 3000 }, (_, index) => ({
    name: `story ${index}`.padEnd(40, '.'),
    status: 'noChanges',
  }));
  world.service.answer('getBuildStatus', { ...FINISHED, stories });
  const queued: (() => void)[] = [];
  let endedWhileQueued: boolean | undefined;

  const run = await world.run(async () => {
    let queuedOne = () => {};
    const waiting = new Promise<void>((resolve) => (queuedOne = resolve));
    const slowPipe = (_chunk: unknown, callback?: () => void) => {
      if (callback) {
        queued.push(callback);
        queuedOne();
      }
      return true;
    };
    vi.mocked(process.stdout.write).mockImplementation(slowPipe as never);
    vi.mocked(process.stderr.write).mockImplementation(slowPipe as never);

    const ending = view('7', { wait: true, json: true } as never);
    // Until the command waits for the pipe, or has ended without waiting.
    await world.clock.passUntil(Promise.race([waiting, ending.catch(() => {})]));
    // Time enough for the command to end, if it did not wait for the pipe.
    await world.clock.advance(1000);
    endedWhileQueued = vi.mocked(process.exit).mock.calls.length > 0;
    queued.forEach((release) => release());
    await ending;
  });

  expect(queued.length).toBeGreaterThan(0);
  expect(endedWhileQueued, 'bytes are still queued, so the process must not end').toBe(false);
  expect(run.exitCode).toBe(0);
});

it('--json, with --wait too, puts the review on each story', async () => {
  const stories = [{ name: 'Feed - Failed', status: 'rejected', baseline: null }];
  world.service.answer('getBuildStatus', { ...FINISHED, stories });
  world.service.answer('getBuildReview', { stories: [] });

  for (const run of [await runView('7', { json: true }), await viewAndWait({ json: true })]) {
    expect(JSON.parse(run.output).stories).toMatchObject([{ comments: [] }]);
  }
  expect(world.service.requests('getBuildReview')).toHaveLength(2);
});

it('--json lists stories per platform', async () => {
  const story = { storyId: 'Button/Primary', deviceId: 'iphone.15', state: 'final' };
  world.service.answer('getStoriesDiffScope', { isCut: false, stories: [story] });

  const withNoList = await runView('7', { json: true });
  expect(JSON.parse(withNoList.output)).toMatchObject({ runStatus: 'finished' });

  world.service.answer('getBuildStatus', { ...FINISHED, platforms: { ios: { arrived: true } } });
  await runView('7');
  expect(world.service.requests('getStoriesDiffScope')).toHaveLength(0);

  const listed = await runView('7', { json: true });
  expect(JSON.parse(listed.output).platforms.ios.diffScopeStories).toMatchObject([story]);
  expect(listed.exitCode).toBe(0);

  const waited = await viewAndWait({ json: true });
  expect(JSON.parse(waited.output).platforms.ios.diffScopeStories).toMatchObject([story]);
  expect(waited.exitCode).toBe(0);
  vi.useRealTimers();

  world.service.answer('getStoriesDiffScope', { isCut: true, stories: [story] });
  const partial = await runView('7', { json: true });
  expect(JSON.parse(partial.output).platforms.ios.diffScopeStoriesIncomplete).toBe('noNextPage');
  expect(partial.exitCode).toBe(2);
  expect((await viewAndWait({ json: true })).exitCode).toBe(2);
  vi.useRealTimers();

  world.service.answer('getStoriesDiffScope', null);
  const noViewer = await runView('7', { json: true });
  const { ios } = JSON.parse(noViewer.output).platforms;
  expect(ios.diffScopeStoriesNotAvailable).toBe('noDiffScopeViewer');
  expect(ios.diffScopeStories).toBeUndefined();
  expect(noViewer.exitCode).toBe(0);
});

it('screens with no picture are never read as passed', async () => {
  world.service.answer('getBuildStatus', {
    ...FINISHED,
    showsOnlyBranchChanges: true,
    status: 'approved',
    devices: TEST_DEVICES,
    noPicture: NO_PICTURE,
  });

  const waited = await viewAndWait();
  expect(waited.output).toContain('2 screens ended with no picture');
  expect(waited.output).toContain('Story Profile on iphone.15 (iOS 17): no answer in time');
  expect(waited.output).toContain('Scene Feed - Home on iphone.15 (iOS 17): never settled');
  expect(waited.exitCode).toBe(0);
  vi.useRealTimers();

  for (const output of [waited.output, (await runView('7')).output]) {
    expect(output).toContain('44 stories tested, 2 with no picture');
    expect(output).not.toContain('All stories passed');
  }
});

it('a web screen with no picture is a scene, named with the look it is missing in', async () => {
  const size = { id: 'web.desktop', osVersion: '1', platform: 'web' };
  const missing = { kind: 'story', storyName: 'Home', device: 'web.desktop', osVersion: '1' };
  world.service.answer('getBuildStatus', {
    ...FINISHED,
    status: 'approved',
    platforms: { web: { arrived: true } },
    devices: [size, size],
    stories: [{ name: 'Home', status: 'approved', baseline: null }],
    noPicture: [
      { ...missing, snapshotId: 'home🔗web.desktop-1-light-en_US', reason: 'never settled' },
      { ...missing, snapshotId: 'home🔗web.desktop-1-dark-pl_PL', reason: 'never settled' },
    ],
  });

  const waited = await viewAndWait();
  expect(waited.output).toContain('Scene Home on web.desktop (light, en_US): never settled');
  expect(waited.output).toContain('Scene Home on web.desktop (dark, pl_PL): never settled');
  vi.useRealTimers();

  const { output } = await runView('7');
  expect(output).toMatch(/^SCENE\s+STATUS/m);
  expect(output).not.toMatch(/^STORY/m);
});

it('a phone asked for in two looks names the look a picture is missing in', async () => {
  const phone = { id: 'iphone.15', osVersion: '17', platform: 'ios' };
  world.service.answer('getBuildStatus', {
    ...FINISHED,
    status: 'approved',
    devices: [phone, phone],
    noPicture: [{ ...NO_PICTURE[0], snapshotId: 'profile🔗iphone.15-17-dark-en_US-plus1' }],
  });

  expect((await viewAndWait()).output).toContain(
    'Story Profile on iphone.15 (iOS 17, dark, en_US, font scale +1): no answer in time'
  );
  vi.useRealTimers();
});

it('a failure shows the recorded details', async () => {
  world.service.answer('getBuildStatus', {
    runStatus: 'error',
    runError: 'system',
    devices: TEST_DEVICES,
    runFailure: {
      stage: 'capture',
      ...DEVICE,
      causeLine: 'the simulator stopped answering while Feed - Home was open',
      reference: 'run-7f3a9c-ios',
      retried: true,
    },
  });

  const recorded = (await viewAndWait()).output;
  expect(recorded).toContain(
    'It failed at the capture stage on iphone.15 (iOS 17): the simulator stopped answering while Feed - Home was open'
  );
  expect(recorded).toContain('Sherlo retried it and it failed again.');
  expect(recorded).toContain('quote run-7f3a9c-ios');
  expect(recorded).not.toContain('Error: "system"');

  // An older service records no details.
  world.service.answer('getBuildStatus', { runStatus: 'error', runError: 'system' });
  const older = (await viewAndWait()).output;
  expect(older).toContain('Error: "system"');
  expect(older).not.toContain('It failed at');
  expect(older).not.toContain('with no picture');
});
