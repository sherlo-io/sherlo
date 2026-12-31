/**
 * THE REVIEW `sherlo view <n> --json` prints on each story: what people wrote on it, and the
 * pictures of a story they rejected or commented on.
 *
 * The command runs for real against the faked outside world.
 */
import { PROJECT_API_TOKEN_LENGTH } from '@sherlo/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import view from '..';

/** Every field the status read asks for: the faked service answers an unset one as null. */
const STORIES = [
  { name: 'Feed - Failed', status: 'rejected', baseline: null, reason: null, candidates: null },
  { name: 'Feed - Empty', status: 'approved', baseline: null, reason: null, candidates: null },
];
const FINISHED = { runStatus: 'finished', stories: STORIES };
const COMMENT = {
  id: 'c1',
  message: 'The retry button is cut off.',
  author: null,
  createdAt: '2026-01-10T10:00:00.000Z',
  updatedAt: null,
  buildIndex: 5,
};
const PICTURE = {
  device: {
    id: 'pixel.7',
    osVersion: '14',
    osTheme: 'light',
    osLocale: 'en_US',
    osFontScale: '1',
  },
  status: 'rejected',
  snapshotUrl: 'https://pictures.test/now.png',
  baselineUrl: null,
  comparisonUrl: null,
};
const REVIEW = { stories: [{ name: 'Feed - Failed', comments: [COMMENT], pictures: [PICTURE] }] };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.project({ 'sherlo.config.json': { devices: [{ id: 'pixel.7', osVersion: '14' }] } });
  process.env.SHERLO_TOKEN = `${'s'.repeat(PROJECT_API_TOKEN_LENGTH)}tm0000017`;
  world.service.answer('getBuildStatus', FINISHED);
  world.service.answer('getBuildReview', REVIEW);
});
afterEach(() => world.close());

async function viewJson() {
  const run = await world.run(() => view('7', { json: true } as never));
  expect(run.error).toBeUndefined();
  return { exitCode: run.exitCode, record: JSON.parse(run.output) };
}

const reviewReads = () => world.service.requests('getBuildReview');

it('each story carries its comments, and a rejected or commented one its pictures', async () => {
  const { record, exitCode } = await viewJson();

  const [failed, empty] = record.stories;
  expect(failed).toEqual({ ...STORIES[0], comments: [COMMENT], pictures: [PICTURE] });
  expect(empty).toEqual({ ...STORIES[1], comments: [] });
  expect(record.reviewIncomplete).toBeUndefined();
  expect(exitCode).toBe(0);
  expect(reviewReads().map(({ variables }) => variables)).toEqual([
    { buildIndex: 7, projectIndex: 7, teamId: 'tm000001' },
  ]);
});

it('a review that cannot be read is said so, and never reads as no comments', async () => {
  const rows: [() => void, string][] = [
    [
      () => world.service.refuse('getBuildReview', { errorType: 'FieldUndefined', message: 'no' }),
      'FieldUndefined',
    ],
    [
      () => world.service.refuse('getBuildReview', { errorType: 'Unauthorized', message: 'no' }),
      'authRefused',
    ],
    [() => world.service.answer('getBuildReview', null), 'requestFailed'],
  ];

  for (const [breakTheRead, code] of rows) {
    breakTheRead();
    const { record, exitCode } = await viewJson();
    expect.soft(record.reviewIncomplete, code).toBe(code);
    expect.soft(record.stories, code).toEqual(STORIES);
    expect.soft(record.runStatus, code).toBe('finished');
    expect.soft(exitCode, code).toBe(0);
  }
});

it('a comment that can be answered carries its devices, tags and state, printed safely', async () => {
  const answered = {
    isByAgent: false,
    isResolved: false,
    author: 'Anna\u001b[2J',
    resolvedAt: null,
    resolvedBy: 'Jan\u001b[2J',
    isResolvedByAgent: false,
    devices: [{ targetId: 'd1', name: 'Pixel 7', osVersion: '14', osTheme: null }],
    tags: [{ n: 1, device: 'd1', testID: null, text: 'Retry\u001b[2J' }],
  };
  world.service.answer('getBuildReview', {
    stories: [{ ...REVIEW.stories[0], viewId: 'v1', comments: [{ ...COMMENT, ...answered }] }],
  });

  const { record } = await viewJson();

  expect(record.stories[0].viewId).toBe('v1');
  expect(record.stories[0].comments[0]).toEqual({
    ...COMMENT,
    author: 'Anna[2J',
    resolvedBy: 'Jan[2J',
    isResolved: false,
    isResolvedByAgent: false,
    devices: [{ targetId: 'd1', name: 'Pixel 7', osVersion: '14' }],
    tags: [{ n: 1, device: 'd1', text: 'Retry[2J' }],
  });
});

it('a service without the newer fields is asked again for the older ones', async () => {
  const reviewQueries: string[] = [];
  // An older service refuses any query that names a field it does not have.
  world.service.route('POST', '/graphql', ({ body }) => {
    const { query } = JSON.parse(String(body));
    if (query.includes('getBuildStatus')) return { body: { data: { getBuildStatus: FINISHED } } };
    reviewQueries.push(query);
    return query.includes('isByAgent')
      ? { body: { data: null, errors: [{ errorType: 'FieldUndefined', message: 'no' }] } }
      : { body: { data: { getBuildReview: REVIEW } } };
  });

  const { record } = await viewJson();

  expect(record.reviewIncomplete).toBeUndefined();
  expect(record.stories[0].comments).toEqual([COMMENT]);
  expect(reviewQueries).toHaveLength(2);
});

it('the review is not read for a person, nor for a test with no stories', async () => {
  await world.run(() => view('7', {} as never));

  world.service.answer('getBuildStatus', { runStatus: 'finished' });
  const { record } = await viewJson();

  expect(reviewReads()).toHaveLength(0);
  expect(record.stories).toBeNull();
  expect(record.reviewIncomplete).toBeUndefined();
});
