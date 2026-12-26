/**
 * WHAT A TEST RUN REPORTS: the lines under its row, its story files, the verdict it ends on and
 * the failures it names. Colour is off; printedLines.test.ts holds the bytes.
 */
import chalk from 'chalk';
import { beforeAll, expect, it } from 'vitest';
import { nothingToCaptureWords } from '../../commands/test/waitForQuickCheck';
import { bundleBuildFailureLines } from '../bundleBuildFailure';
import { renderDiffScopeLines } from '../diffScopeLines';
import { renderSegment } from '../renderSegment';
import type { PlatformCapture } from '../testSteps';
import { renderVerdictReviewRequired } from '../verdictCloser';
import { renderRunFailure, type RunFailure } from '../waitDetail';

beforeAll(() => {
  (chalk as unknown as { level: number }).level = 0;
});

const CHANGED_FILE = 'src/components/Button/Button.Text.tsx';

const NARROWED: PlatformCapture = {
  platform: 'android',
  full: false,
  capturedStories: 77,
  storiesInBundle: 384,
  diffScope: {
    storiesChecked: 384,
    storiesLookDifferent: 26,
    storiesCouldNotBeChecked: 51,
    storiesCaptured: 77,
    storiesReused: 307,
    changedFiles: [CHANGED_FILE],
    reason: `${CHANGED_FILE} changed`,
  },
};

const FULL: PlatformCapture = {
  platform: 'ios',
  full: true,
  capturedStories: 0,
  storiesInBundle: 442,
  reason: 'native code changed since Test 14',
  diffScope: {
    reason: 'native code changed since Test 14',
    storiesChecked: 442,
    storiesCaptured: 442,
    storiesReused: 0,
  },
};

const narrowedLines = [
  `384 checked, after ${CHANGED_FILE} changed`,
  '77 captured: 26 look different, 51 could not be checked',
  '307 reuse their last picture',
];
const fullLines = [
  '442 checked, after native code changed since Test 14',
  '442 captured: every story',
  '0 reuse their last picture',
];

/** What `renderSegment` prints for a started test, line by line. */
function startedTest(capture: PlatformCapture[]): string[] {
  const { prints } = renderSegment({
    kind: 'test-started',
    buildIndex: 1,
    capture,
    rowsAbove: { rows: [], printedAsTheyHappened: false },
  });
  return prints.map(([line]) => String(line));
}

it("diff scope lines keep each platform's counts", () => {
  const rows: [string, PlatformCapture[], string[]][] = [
    ['narrowed', [NARROWED], narrowedLines],
    ['full', [FULL], fullLines],
    ['the same on both', [NARROWED, { ...NARROWED, platform: 'ios' }], narrowedLines],
    ['differing', [FULL, NARROWED], ['🤖 Android', ...narrowedLines, '🍎 iOS', ...fullLines]],
    [
      'several changed files',
      [
        {
          ...NARROWED,
          diffScope: {
            ...NARROWED.diffScope,
            changedFiles: ['a.ts', 'b.ts'],
            reason: '2 files changed',
          },
        },
      ],
      ['384 checked, after 2 files changed', ...narrowedLines.slice(1)],
    ],
    [
      'quick check failed',
      [
        {
          ...NARROWED,
          diffScope: {
            storiesChecked: 384,
            storiesCaptured: 197,
            storiesReused: 187,
            reason: `${CHANGED_FILE} changed`,
            quickCheck: 'FAILED',
          },
        },
      ],
      [
        narrowedLines[0],
        '! 197 captured: the quick check could not finish, so every story the change can reach',
        '187 reuse their last picture',
      ],
    ],
    [
      'failed with no counts',
      [
        {
          ...NARROWED,
          diffScope: {
            storiesChecked: null,
            storiesCaptured: null,
            storiesReused: null,
            storiesLookDifferent: null,
            storiesCouldNotBeChecked: null,
            quickCheck: 'FAILED',
          },
        },
      ],
      ['! the quick check could not finish, so every story the change can reach is captured'],
    ],
    ['no numbers', [{ ...NARROWED, diffScope: { reason: 'no main branch' } }], []],
    ['no Diff Scope', [{ ...NARROWED, diffScope: undefined }], []],
  ];
  for (const [name, capture, lines] of rows) {
    expect.soft(renderDiffScopeLines(capture), name).toEqual(lines);
  }

  // The counts are the ones the service answered, never a sum of the CLI's own.
  const answered = {
    ...NARROWED,
    capturedStories: 5,
    diffScope: { ...NARROWED.diffScope, storiesCaptured: 40, storiesReused: 61 },
  };
  expect(renderDiffScopeLines([answered]).slice(1)).toEqual([
    '40 captured: 26 look different, 51 could not be checked',
    '61 reuse their last picture',
  ]);
});

it('story rows carry their marks', () => {
  const rows = startedTest([
    {
      platform: 'ios',
      full: true,
      capturedStories: 0,
      reason: 'no main branch is set',
      storyFiles: ['Hello.stories.tsx', 'Cart.stories.tsx'],
      newStoryFiles: ['Cart.stories.tsx'],
      storyTitles: [
        { storyFile: 'Hello.stories.tsx', title: 'Sanity/Hello', stories: 1 },
        { storyFile: 'Cart.stories.tsx', title: 'Shop/Cart', stories: 2 },
      ],
    },
  ]).filter((line) => /^\s+[+~ ] \S/.test(line));
  expect(rows.map((row) => row.trim())).toEqual([
    '+ Shop/Cart (2 stories)',
    'Sanity/Hello (1 story)',
  ]);

  for (const capture of [NARROWED, FULL]) {
    expect(startedTest([capture]).map((line) => line.trim())).toEqual(
      expect.arrayContaining(renderDiffScopeLines([capture]))
    );
  }

  const both = startedTest([FULL, NARROWED]).map((line) => line.trim());
  const android = both.indexOf('🤖 Android');
  expect(android).toBeGreaterThan(-1);
  expect(both.slice(android, android + 8)).toEqual([
    '🤖 Android',
    ...narrowedLines,
    '🍎 iOS',
    ...fullLines,
  ]);

  const reason = nothingToCaptureWords({
    runStatus: 'finished',
    platforms: {
      android: {
        arrived: true,
        capture: {
          full: false,
          reason: 'src/utils/analytics.ts changed',
          storyFiles: [],
          storiesChecked: 384,
          storiesLookDifferent: 0,
          storiesCouldNotBeChecked: 0,
          storiesCaptured: 0,
          storiesReused: 384,
        },
      },
    },
  });
  const { prints } = renderSegment({
    kind: 'verdict-server-bypassed',
    reason: reason!,
    testIndex: 15,
    rowsAbove: { rows: [], printedAsTheyHappened: false },
  });
  expect(prints.map(([line]) => String(line).trim())).toEqual([
    'Test 15     ✔ Finished: nothing to capture',
    '384 checked, after src/utils/analytics.ts changed',
    '0 captured: 0 look different, 0 could not be checked',
    '384 reuse their last picture, no devices started',
  ]);
});

it('the closing verdict names what needs review', () => {
  const counts = { unreviewed: 2, reported: 1 };
  /** One blank line, the title, its underline, a blank line, then the body. */
  const section = (title: string, ...body: string[]) => [
    '',
    title,
    '═'.repeat(title.length),
    '',
    ...body,
  ];

  expect(
    renderVerdictReviewRequired(
      [
        { name: 'Card', status: 'changed' },
        { name: 'Banner', status: 'new' },
        { name: 'Scales', status: 'review-required' },
        { name: 'Checkout', status: 'rejected' },
        { name: 'Cart', status: 'error' },
        { name: 'Footer', status: 'unchanged' },
      ],
      counts
    )
  ).toEqual(
    section(
      '⚠️ 5 stories need review',
      'Card       changed',
      'Banner     new',
      'Scales     needs review',
      'Checkout   reported',
      'Cart       failed',
      '1 other story has no changes.'
    )
  );

  // A hundred settled stories stay a number, and a status this CLI has not learned is named.
  const settled = Array.from({ length: 100 }, (_, index) => ({
    name: `Settled ${index}`,
    status: index % 2 === 0 ? 'unchanged' : 'approved',
  }));
  expect(
    renderVerdictReviewRequired([{ name: 'Kiosk', status: 'quarantined' }, ...settled], counts)
  ).toEqual(
    section('⚠️ 1 story needs review', 'Kiosk   quarantined', '100 other stories have no changes.')
  );

  const many = Array.from({ length: 13 }, (_, index) => ({
    name: `Screen ${index}`,
    status: 'changed',
  }));
  expect(renderVerdictReviewRequired(many, { unreviewed: 13, reported: 0 })).toEqual(
    section(
      '⚠️ 13 stories need review',
      ...Array.from({ length: 10 }, (_, index) => `Screen ${index}   changed`),
      'And 3 more to review.'
    )
  );

  // With no story named, the counts are what is said.
  const whatToDo = 'Open them in Sherlo to approve or report.';
  const fromCounts = section('⚠️ 3 stories need review', '1 story reported', whatToDo);
  expect(renderVerdictReviewRequired(undefined, counts)).toEqual(fromCounts);
  expect(renderVerdictReviewRequired([{ name: 'Footer', status: 'approved' }], counts)).toEqual(
    fromCounts
  );
  expect(renderVerdictReviewRequired(undefined, { unreviewed: 3, reported: 0 })).toEqual(
    section('⚠️ 3 stories need review', whatToDo)
  );
  expect(renderVerdictReviewRequired(undefined, { unreviewed: 1, reported: 0 })).toEqual(
    section('⚠️ 1 story needs review', 'Open it in Sherlo to approve or report.')
  );
});

it('a run failure names its stage and device', () => {
  const failure: RunFailure = {
    stage: 'build',
    device: 'iphone.15 (iOS 17)',
    cause: 'the build broke',
    reference: 'ref-1',
    retried: false,
  };
  const rows: [Partial<RunFailure>, string][] = [
    [{}, 'It failed at the build stage on iphone.15 (iOS 17): the build broke'],
    [{ device: null }, 'It failed at the build stage: the build broke'],
    [{ stage: null }, 'It failed on iphone.15 (iOS 17): the build broke'],
    [{ stage: null, device: null }, 'It failed: the build broke'],
  ];
  for (const [change, line] of rows) {
    expect.soft(renderRunFailure({ ...failure, ...change })[0]).toBe(line);
  }
});

it('a bundle failure shows its place', () => {
  const syntax = bundleBuildFailureLines({
    kind: 'syntax',
    message: 'Unexpected token',
    file: 'src/App.tsx',
    line: 4,
    column: 9,
    frame: ['> 4 | const = 1'],
  });
  expect(syntax).toEqual(
    expect.arrayContaining(['  src/App.tsx:4:9', '  Unexpected token', '    > 4 | const = 1'])
  );

  // The type check resolves this import and the bundler does not.
  const unresolved = bundleBuildFailureLines({
    kind: 'unresolved-import',
    message: 'Unable to resolve "scenes/helpers"',
    importPath: 'scenes/helpers',
    knownToTheTypeCheck: 'baseUrl "src"',
  });
  expect(unresolved.join('\n')).toContain('tsconfig.json resolves scenes/helpers (baseUrl "src")');

  const noFile = bundleBuildFailureLines({ kind: 'other', message: 'Something broke' });
  expect(noFile[2]).toBe('  Something broke');
});
