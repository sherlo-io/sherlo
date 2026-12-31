/**
 * HOW A WAIT ENDS: the exit code and the closing lines of `--wait`, by what the service says
 * about the test.
 *
 * The wait runs for real against the faked outside world, with its clock moved by the test.
 */
import { PROJECT_API_TOKEN_LENGTH } from '@sherlo/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import { closeTheRun, waitForBuildResult } from '../../commands/test';

const TOKEN = `${'s'.repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
const REVIEW_URL = 'https://app.sherlo.io/build?t=tm000001&p=7&b=1';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.clock.freeze('2026-01-15T12:00:00Z');
});
afterEach(() => world.close());

const counts = (unreviewed = 0, reported = 0, noChanges = 5) => ({
  approved: 0,
  noChanges,
  reported,
  unreviewed,
});
const finished = (more: object = {}) => ({
  runStatus: 'finished',
  viewStatusesCount: counts(),
  ...more,
});

/** Waits for Test 1, as `sherlo view 1 --wait` does. */
function wait(params: { serverBypassed?: boolean } = {}) {
  return world.run(() =>
    world.clock.passUntil(
      waitForBuildResult({
        token: TOKEN,
        buildIndex: 1,
        projectIndex: 7,
        teamId: 'tm000001',
        ...params,
      })
    )
  );
}

async function waitFor(test: object) {
  world.service.answer('getBuildStatus', test);
  const run = await wait();
  expect(run.error).toBeUndefined();
  return { code: run.value, output: run.output };
}

/** The gated test: the service says which verdict it is. */
const gated = (status: string, more: object = {}) =>
  finished({ showsOnlyBranchChanges: true, status, ...more });

const NO_PICTURE = [{ kind: 'story', name: 'Feed', device: 'iPhone 15 (iOS 17)', reason: 'stuck' }];

it('each result gives its exit code and closing lines', async () => {
  const rows: [string, object, number, string[], string[]][] = [
    ['green', finished(), 0, ['All stories passed'], ['need review']],
    [
      'unreviewed',
      finished({ viewStatusesCount: counts(2) }),
      4,
      ['2 stories need review', 'Open them in Sherlo to approve or report.'],
      ['All stories passed'],
    ],
    [
      'reported',
      finished({ viewStatusesCount: counts(2, 1) }),
      1,
      ['3 stories need review', '1 story reported'],
      [],
    ],
    [
      'error',
      { runStatus: 'error', runError: 'user_runner' },
      2,
      ['Test 1 ended as "error".', 'Error: "user_runner"'],
      [],
    ],
    ['canceled', { runStatus: 'canceled' }, 2, ['Test 1 ended as "canceled".'], []],
    [
      'gated green, with an older tally that would block',
      gated('noChanges', {
        diffScopeInfo: { capturedSnapshotCount: 3, inheritedSnapshotCount: 41 },
      }),
      0,
      ['No visual changes', '3 captured on this branch, 41 carried over unchanged.'],
      [],
    ],
    [
      'gated green, no counts of pictures',
      gated('noChanges'),
      0,
      ['All snapshots match their baselines.'],
      ['captured on this branch'],
    ],
    ['gated approved', gated('approved'), 0, [], ['need review']],
    [
      'nothing recorded',
      gated('unreviewed', {
        viewStatusesCount: counts(0, 0, 0),
        diffScopeInfo: { capturedSnapshotCount: 0, inheritedSnapshotCount: 0 },
      }),
      1,
      ['Nothing was recorded'],
      ['All stories passed', '0 stories'],
    ],
    [
      'gated unreviewed',
      gated('unreviewed', { viewStatusesCount: counts(2) }),
      4,
      ['2 stories need review'],
      ['Nothing was recorded'],
    ],
    ['gated reported', gated('reported', { viewStatusesCount: counts(2, 1) }), 1, [], []],
    [
      'not gated: the server verdict is ignored',
      finished({ showsOnlyBranchChanges: false, status: 'unreviewed' }),
      0,
      ['All stories passed'],
      [],
    ],
    [
      'gated green, a screen with no picture',
      gated('noChanges', { noPicture: NO_PICTURE }),
      0,
      ['with no picture'],
      ['No visual changes', 'All stories passed'],
    ],
    [
      'green, a screen with no picture',
      finished({ noPicture: NO_PICTURE }),
      0,
      ['with no picture'],
      ['All stories passed'],
    ],
  ];

  for (const [name, test, code, said, unsaid] of rows) {
    const ended = await waitFor(test);
    expect.soft(ended.code, name).toBe(code);
    for (const words of said) expect.soft(ended.output, name).toContain(words);
    for (const words of unsaid) expect.soft(ended.output, name).not.toContain(words);
  }
});

const bypass = (android?: string, ios?: string) => ({
  capturedSnapshotCount: 0,
  inheritedSnapshotCount: 384,
  platforms: { android: { reason: android }, ios: { reason: ios } },
});

it('a bypass turns the run green and says who and why', async () => {
  const both = await waitFor(
    finished({ diffScopeInfo: bypass('nothing changed on Android', 'nothing changed on iOS') })
  );
  expect(both.code).toBe(0);
  expect(both.output).toContain(
    'Test 1      ✔ Finished: nothing to test: nothing changed on Android'
  );
  expect(both.output).not.toContain('nothing changed on iOS');
  expect(both.output).not.toContain('All stories passed');
  expect(both.output).not.toContain('http');

  const iosOnly = await waitFor(
    finished({ diffScopeInfo: bypass(undefined, 'nothing changed on iOS') })
  );
  expect(iosOnly.output).toContain('Finished: nothing to test: nothing changed on iOS');

  // Without a reason, or with pictures taken, it is an ordinary green.
  for (const diffScopeInfo of [bypass(), { ...bypass('why'), capturedSnapshotCount: 2 }]) {
    expect((await waitFor(finished({ diffScopeInfo }))).output).toContain('All stories passed');
  }

  // The numbers of each platform replace the server's sentence.
  const counted = await waitFor(
    gated('noChanges', {
      diffScopeInfo: bypass('no change reaches any story'),
      platforms: {
        android: {
          arrived: true,
          capture: {
            full: false,
            reason: 'src/utils/analytics.ts changed',
            storyFiles: [],
            quickCheck: 'FINISHED',
            storiesChecked: 384,
            storiesLookDifferent: 0,
            storiesCouldNotBeChecked: 0,
            storiesCaptured: 0,
            storiesReused: 384,
          },
        },
      },
    })
  );
  expect(counted.output).toContain('Finished: nothing to capture');
  expect(counted.output).toContain('384 checked, after src/utils/analytics.ts changed');
  expect(counted.output).toContain('0 captured: 0 look different, 0 could not be checked');
  expect(counted.output).toContain('384 reuse their last picture, no devices started');
  expect(counted.output).not.toContain('no change reaches any story');
});

it('an app that failed to start is named per platform', async () => {
  const failed = (runErrorPlatform: string, runErrorMessage: string | null) => ({
    runStatus: 'error',
    runError: 'user_runner',
    runErrorReason: 'appFailedToStart',
    runErrorPlatform,
    runErrorMessage,
  });

  const android = (
    await waitFor(failed('android', 'TypeError: undefined is not a function\n    at load'))
  ).output;
  expect(android).toMatch(
    /App failed to start on Android\nTypeError: undefined is not a function\n.*Review: .*\/build\?/
  );
  expect(android).not.toContain('user_runner');

  const ios = (await waitFor(failed('ios', null))).output;
  expect(ios).toMatch(/App failed to start on iOS\n.*Review: .*\/build\?/);
});

it('the verdict waits for the story counts', async () => {
  const story = (status: string) => ({ name: 'Feed', status, reason: null });
  const reads = [
    // Finished, but the counts are not written yet: no false green.
    { runStatus: 'finished' },
    finished({ stories: [story('noChanges')] }),
    // The stories still move.
    finished({ viewStatusesCount: counts(1), stories: [story('unreviewed')] }),
  ];
  world.service.answer('getBuildStatus', () => reads.shift() ?? reads_last);
  const reads_last = reads[2];

  const run = await wait();

  expect(run.value).toBe(4);
  expect(world.service.requests('getBuildStatus')).toHaveLength(4);
  expect(run.output.match(/need(s)? review/g)).toHaveLength(1);
  expect(run.output).not.toContain('All stories passed');
});

it('the review link shows only when a story waits', async () => {
  /** Ends a run whose test the server closed at once, as `sherlo test` does. */
  async function close(waits: boolean, unreviewed: number) {
    world.service.answer(
      'getBuildStatus',
      finished({
        viewStatusesCount: counts(unreviewed),
        diffScopeInfo: bypass('no change reaches any story'),
      })
    );
    const run = await world.run(() =>
      world.clock.passUntil(
        closeTheRun({
          commandParams: {
            credential: {
              kind: 'projectToken',
              token: TOKEN,
              teamId: 'tm000001',
              projectIndex: 7,
            },
            wait: waits,
          } as never,
          buildIndex: 1,
          url: REVIEW_URL,
          serverBypassed: true,
          platformRows: [],
        })
      )
    );
    expect(run.error).toBeUndefined();
    return run.output;
  }

  for (const waits of [true, false]) {
    const waiting = await close(waits, 1);
    expect(waiting.split(REVIEW_URL), `wait ${waits}`).toHaveLength(2);
    expect(waiting.trimEnd().split('\n').pop()).toContain(`Review: ${REVIEW_URL}`);

    expect(await close(waits, 0), `wait ${waits}`).not.toContain(REVIEW_URL);
  }
});

it('a web app test is told in scenes, though its push counts none', async () => {
  const web = { platforms: { web: { storiesInBundle: null, scenesInBundle: null } } };
  const nothingRecorded = { capturedSnapshotCount: 0, inheritedSnapshotCount: 0 };
  const rows: [object, string][] = [
    [finished(web), 'All scenes passed'],
    [finished({ ...web, viewStatusesCount: counts(1) }), '1 scene needs review'],
    [
      gated('unreviewed', {
        ...web,
        viewStatusesCount: counts(0, 0, 0),
        diffScopeInfo: nothingRecorded,
      }),
      'The test captured no scenes and carried none over',
    ],
  ];

  for (const [answer, line] of rows) {
    const { output } = await waitFor(answer);
    expect(output).toContain(line);
    expect(output).not.toMatch(/\bstor(y|ies)\b/i);
  }
});
