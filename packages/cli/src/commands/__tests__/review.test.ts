/**
 * `sherlo review <test>`: which pictures it reviews, what it refuses before writing, and how it
 * says the service's refusals.
 *
 * The command runs for real in a project of its own, against the faked outside world.
 */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import review from '../review';

const TOKEN = 'sht_reviewlogintoken00000000000000';

/** `waiting` pictures wait for a review, `carried` wait too and come from an earlier test. */
const screen = (name: string, waiting: number, carried = 0) => ({
  viewId: `view-${name}`,
  name,
  pictures: Array.from({ length: waiting + carried }, (_, index) => ({
    targetId: `device-${index}`,
    status: 'unreviewed',
    isWaiting: true,
    isInherited: index >= waiting,
  })),
});

const ANSWER = { reviewedCount: 2, notReviewed: [], waitingCount: 0, status: 'approved' };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.project({ 'sherlo.config.json': { projectId: 'k3j9x2ab/4' } });
  world.savedLogins({ [world.service.url]: { email: 'anna@example.com', token: TOKEN } });
  testHas([screen('Button', 1, 1), screen('Card', 2)]);
  world.service.answer('reviewScreens', ANSWER);
});
afterEach(() => world.close());

/** A finished test with these screens; the story of the one `failed` names failed on a device. */
function testHas(screens: ReturnType<typeof screen>[], failed?: string) {
  world.service.answer('getBuildStatus', {
    runStatus: 'finished',
    stories: screens.map(({ name }) => ({
      name,
      status: name === failed ? 'error' : 'unreviewed',
    })),
  });
  // Like the service, it answers only the stories it was asked for.
  world.service.answer('getBuildReview', ({ storyNames }) => ({
    stories: screens.filter(({ name }) => storyNames.includes(name)),
  }));
}

/** `npx sherlo review 7 <options>`. */
function runReview(options: Record<string, unknown>) {
  return world.run(() => review('7', options as never));
}

const writes = () => world.service.requests('reviewScreens');
const picturesOf = (write: number) =>
  (writes()[write].variables.screens as { viewId: string; targetId: string }[]).map(
    ({ viewId, targetId }) => `${viewId} ${targetId}`
  );

it('with no decision it lists the waiting pictures and writes nothing', async () => {
  const picture = (isWaiting: boolean, isInherited: boolean) => ({
    targetId: 'device-0',
    status: 'unreviewed',
    isWaiting,
    isInherited,
    device: {
      id: 'pixel.7',
      osVersion: '13',
      osTheme: 'light',
      osLocale: 'en_US',
      osFontScale: 'M',
    },
    snapshotUrl: 'https://pictures/new',
    baselineUrl: 'https://pictures/saved',
    comparisonUrl: null,
  });
  testHas(
    [
      { viewId: 'v1', name: 'Button', pictures: [picture(true, false), picture(true, true)] },
      { viewId: 'v2', name: 'Done', pictures: [picture(false, false)] },
      { viewId: 'v3', name: 'Broken', pictures: [picture(true, false)] },
    ],
    'Broken'
  );

  const run = await runReview({ json: true });
  const shown = await runReview({});

  expect(run.exitCode).toBe(0);
  const { waiting, failedScreens } = JSON.parse(run.output);
  expect(failedScreens).toBe(1);
  expect(waiting.map(({ name }: { name: string }) => name)).toEqual(['Button']);
  expect(waiting[0].pictures[1]).toEqual({
    device: picture(true, true).device,
    isInherited: true,
    snapshotUrl: 'https://pictures/new',
    baselineUrl: 'https://pictures/saved',
    comparisonUrl: null,
    status: 'unreviewed',
  });
  expect(world.service.requests('getBuildReview')[0].variables.withLinks).toBe(true);
  expect(shown.output).toContain('[carried over]');
  expect(writes()).toHaveLength(0);
});

it('--approve takes every waiting picture of the named screens', async () => {
  const run = await runReview({ approve: ['Button'] });

  expect(run.error).toBeUndefined();
  expect(world.service.requests('getBuildReview')[0].variables).toMatchObject({
    storyNames: ['Button'],
    withLinks: false,
  });
  expect(picturesOf(0)).toEqual(['view-Button device-0', 'view-Button device-1']);
  expect(writes()[0].variables).toMatchObject({ status: 'approved', buildIndex: 7 });
});

it('--approve-all leaves out carried-over pictures and failed screens, and says so', async () => {
  // 'Broken' failed on one device and still waits on another.
  testHas([screen('Button', 1, 1), screen('Card', 2), screen('Broken', 1)], 'Broken');

  const run = await runReview({ approveAll: true, json: true });

  expect(picturesOf(0)).toEqual([
    'view-Button device-0',
    'view-Card device-0',
    'view-Card device-1',
  ]);
  expect(JSON.parse(run.output)).toMatchObject({
    decision: 'approved',
    leftOut: { carriedOver: 1, failedScreens: 1 },
  });
});

it('many pictures go in several writes, and a screen is never split', async () => {
  testHas([screen('A', 30), screen('B', 30)]);

  await runReview({ reject: ['A', 'B'], comment: 'The label is cut off' });

  expect(writes().map((_, index) => picturesOf(index).length)).toEqual([30, 30]);
  expect(writes()[1].variables).toMatchObject({
    status: 'reported',
    comment: 'The label is cut off',
  });
});

it('a write refused after others went through says how many stay reviewed', async () => {
  testHas([screen('A', 30), screen('B', 30)]);
  // The service takes the first write and refuses the next one.
  world.service.answer('reviewScreens', () => {
    world.service.refuse('reviewScreens', {
      errorType: 'Error',
      message: 'resolvers:mutations:reviewScreens:agentReviewsOff',
    });
    return { ...ANSWER, reviewedCount: 30 };
  });

  const run = await runReview({ approve: ['A', 'B'] });

  expect(picturesOf(0)[0]).toBe('view-A device-0');
  expect(picturesOf(1)[0]).toBe('view-B device-0');
  expect(run.error?.message).toContain('Pictures reviewed before this stay reviewed: 30');
  expect(run.exitCode).not.toBe(0);
});

it('more than 50 screens are read in groups, and the writes add up', async () => {
  testHas(Array.from({ length: 60 }, (_, index) => screen(`Screen ${index}`, 1)));
  world.service.answer('reviewScreens', ({ screens }) => ({
    ...ANSWER,
    reviewedCount: screens.length,
  }));

  const run = await runReview({ approveAll: true, json: true });

  const reads = world.service.requests('getBuildReview');
  expect(reads.map(({ variables }) => variables.storyNames.length)).toEqual([50, 10]);
  expect(JSON.parse(run.output).reviewedCount).toBe(60);
});

it('a test whose run ended without finishing is not told to wait for it', async () => {
  world.service.answer('getBuildStatus', { runStatus: 'canceled' });

  const run = await runReview({ approveAll: true });

  expect(run.error?.message).toContain('cannot be reviewed');
});

it('a picture left unreviewed is named and exits 2, as an incomplete result', async () => {
  world.service.answer('reviewScreens', {
    ...ANSWER,
    notReviewed: [{ viewId: 'view-Card', targetId: 'device-0' }],
  });

  const run = await runReview({ approve: ['Card'] });

  expect(run.output).toContain('Not reviewed: "Card"');
  expect(run.exitCode).toBe(2);
});

it('a wrong call is refused before anything is written', async () => {
  testHas([screen('Button', 1), screen('Done', 0)]);
  const rows: [Record<string, unknown>, string][] = [
    [{ comment: 'Cut off' }, '`--comment` goes with a decision'],
    [{ approve: ['Button'], approveAll: true }, 'Pass exactly one of these'],
    [{ reject: ['Button'] }, 'A rejection needs a comment'],
    [{ approve: ['Button', 'Buton'] }, 'has no screen named "Buton"'],
    [{ approve: ['Button', 'Done'] }, 'Not waiting for a review: "Done"'],
  ];

  for (const [options, said] of rows) {
    expect.soft((await runReview(options)).error?.message, said).toContain(said);
  }
  expect(writes()).toHaveLength(0);
});

it.each([
  [
    { errorType: 'Error', message: 'resolvers:mutations:reviewScreens:agentReviewsOff' },
    'a member turns on "Allow agent reviews"',
  ],
  [
    { errorType: 'NotACliLogin', message: 'Only a CLI login can review screens' },
    'Only a login made by `npx sherlo login` reviews',
  ],
])('a refusal of the service says what to do next (%j)', async (refusal, sentence) => {
  world.service.refuse('reviewScreens', refusal);

  const run = await runReview({ approveAll: true });

  expect(run.error?.message).toContain(sentence);
  expect(run.exitCode).not.toBe(0);
});

it.each([
  ['getBuildReview', {}, "UnknownArgument: Unknown field argument 'storyNames'"],
  ['getBuildReview', { approveAll: true }, "FieldUndefined: Field 'viewId' is undefined"],
  ['reviewScreens', { approveAll: true }, "UnknownType: Unknown type 'ReviewScreenInput'"],
  ['reviewScreens', { approveAll: true }, "FieldUndefined: Field 'reviewScreens' is undefined"],
] as const)(
  'a service that does not know all of `%s` yet is said in words (%j, %s)',
  async (operation, options, refusal) => {
    world.service.refuse(operation, {
      errorType: 'ValidationError',
      message: `Validation error of type ${refusal}`,
    });

    const run = await runReview(options);

    expect(run.error?.message).toContain('This team cannot review from the command line yet.');
    expect(run.error?.message).not.toContain('GraphQL');
  }
);
