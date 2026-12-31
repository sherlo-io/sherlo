/**
 * THE BUILD-VIEW LINES - what `sherlo view` prints about one build, and its
 * `--json` record, the one read-back of everything about a test.
 *
 * Pure, like the rest of `src/render/`: state in, bytes out. The command decides
 * WHICH of these happen and in what order; this decides what each one looks
 * like.
 */
import chalk from 'chalk';
import type {
  BuildStatus,
  ReviewComment,
  ReviewPicture,
  StoriesOfDiffScopeOfPlatform,
} from '../helpers';
import {
  storyStatusWord,
  renderVerdictNoChanges,
  renderVerdictPassed,
  renderVerdictReviewRequired,
} from './verdictCloser';
import type { BuildStatusPlatform } from '../types';
import type { ScreenKind } from './testSteps';

/* ========================================================================== */
/* `sherlo view`'s own lines                                                  */
/* ========================================================================== */

/**
 * The run status in plain words - never the wire's own (`inProgress`). An unmapped status falls
 * through to the raw wire value rather than to a blank: a status this table has not learned yet is
 * information, not nothing.
 */
const RUN_STATUS_WORD: Record<string, string> = {
  queued: 'queued',
  waiting: 'waiting',
  inProgress: 'running',
  finished: 'finished',
  error: 'failed',
  canceled: 'canceled',
};

/** The run status in plain words: `running`, `queued`, `waiting`. */
export function runStatusWord(runStatus: string): string {
  return RUN_STATUS_WORD[runStatus] ?? runStatus;
}

/**
 * `Test 7 · running` - the first line `sherlo view` prints.
 *
 * It names the test and its run status and NOTHING ELSE. A branch and a commit
 * belong on this line, but `getBuildStatus` does not carry the build's git info
 * and this checkout's git describes a different commit, so printing either
 * would be a guess dressed as a fact.
 */
export function renderBuildViewHeader(buildIndex: number, runStatus: string): string {
  return `${chalk.green(`Test ${buildIndex}`)} · ${runStatusWord(runStatus)}`;
}

/** Which test a `view` given no number picked. */
export function renderBuildViewNewest(
  buildIndex: number,
  branch: string | null,
  askedByBranch: boolean
): string {
  if (askedByBranch) return `Newest test on branch ${branch}: Test ${buildIndex}`;
  const onBranch = branch ? `, on branch ${branch}` : '';
  return `Newest test of the project: Test ${buildIndex}${onBranch}`;
}

/** `0 approved · 0 reported · 3 unreviewed · 41 no changes` - the four review counts, in one dim line. */
export function renderBuildViewTally(counts: ReviewCounts): string {
  return chalk.dim(
    `${counts.approved} approved · ${counts.reported} reported · ` +
      `${counts.unreviewed} unreviewed · ${counts.noChanges} no changes`
  );
}

type ReviewCounts = { approved: number; noChanges: number; reported: number; unreviewed: number };

/**
 * The verdict, as the section `--wait` ends with (./verdictCloser): `⚠️ 3 stories need review`,
 * `✅ No visual changes`, `✅ All stories passed` once every change was approved.
 *
 * THE REVIEW STATUS IS ONLY READ FOR A FINISHED TEST. The server computes `status` off the review
 * counts whatever the run is doing, so a test still capturing answers `unreviewed` - and a verdict
 * over a run that has not finished would be plainly false. A running test ends on the `👉 Next step`
 * section instead (../commands/view/printBuildView); a test that failed says so in its header, and
 * nothing more here.
 *
 * NO LINES when the wire gave the CLI nothing to say: the test finished but the API sent no review
 * status (an older API). Saying nothing is the honest rendering of that.
 */
export function renderBuildViewStatus({
  runStatus,
  status,
  counts,
  holds,
  noPicture,
}: {
  runStatus: string;
  status?: 'approved' | 'noChanges' | 'reported' | 'unreviewed';
  counts?: ReviewCounts;
  /** What the build holds (`stories` when absent); its screens are worded as that. */
  holds?: ScreenKind;
  /** Screens tested and screens with no picture: a green verdict then never says all passed. */
  noPicture?: { tested: number; count: number };
}): string[] {
  if (runStatus !== 'finished') return [];

  if (noPicture && (status === 'noChanges' || status === 'approved')) {
    return renderVerdictPassed(holds, noPicture);
  }
  if (status === 'noChanges') return renderVerdictNoChanges();
  if (status === 'approved') return renderVerdictPassed(holds);
  if ((status === 'unreviewed' || status === 'reported') && counts) {
    return renderVerdictReviewRequired(undefined, counts, holds);
  }
  return [];
}

/* ========================================================================== */
/* `sherlo view --json`: the record            */
/* ========================================================================== */

/**
 * One row of `stories[]`, exactly as `getBuildStatus` sends it and exactly as
 * the JSON prints it - a field lift, never a translation. `status` stays a plain string (not a narrowed union) for the
 * same reason it does on the wire type in commands/test/waitForBuildResult: a status
 * this CLI has not learned yet must still pass through.
 */
export type ViewStory = {
  name: string;
  status: string;
  baseline: { buildIndex: number } | null;
  /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
  reason?: string | null;
  /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
  candidates?: { buildIndex: number }[] | null;
  /**
   * What people wrote on the story, oldest first (`getBuildReview`, not `getBuildStatus`). `[]`
   * when nobody commented; absent when the review was not read.
   */
  comments?: ReviewComment[];
  /** Names the story to `sherlo answer`; there when a comment of the story can be answered. */
  viewId?: string;
  /** The story's pictures per device, only on a story that was rejected or commented on. */
  pictures?: ReviewPicture[];
};

/**
 * THE WHOLE `sherlo view <n> --json` RECORD - one read-back for everything about a test. Every key is one the JSON prints under its own
 * name, in this order, and agents read them, so a name never changes once shipped.
 *
 * A FIELD LIFT OFF `getBuildStatus`, with each story's review beside it
 * (commands/view/printBuildView's `viewJsonOf`), never a translation: absent means the service
 * did not say (an older API), `null` means it said "none", and nothing is ever filled in as a zero.
 */
export type ViewJson = {
  runStatus: string;
  buildIndex: number;
  /**
   * Present when no number was given and the newest test was picked: its branch (`null` when the
   * service did not say) and its link.
   */
  newest?: { branch: string | null; url: string };
  /** The build's frozen git identity. `dirty`: the push sent uncommitted changes. */
  commit?: { sha: string; branch: string; dirty?: boolean | null };
  /** `true`: the build shows only what its own branch changed against the main line. */
  showsOnlyBranchChanges?: boolean;
  /** The main line the build was judged against. `null` while the project has none. */
  mainBranch?: string | null;
  /** The CI run that pushed the build. `null` for a push from a person's machine. */
  ciRun?: { provider: string; runId: string } | null;
  /** Why the run ended in `error`: the service's code, and the platform when it was one platform's. */
  runError?: { code: string; platform?: 'android' | 'ios' };
  /** The devices the run was asked for. */
  devices?: BuildStatus['devices'];
  viewStatusesCount?: BuildStatus['viewStatusesCount'];
  /** `null` is what the wire sends for a build whose run errored before any view row existed. */
  stories?: ViewStory[] | null;
  /**
   * The Diff Scope block, build-wide. `reason` is the
   * primary platform's prose, `captured`/`inherited` are story display names, and
   * `ancestorBuildIndex` is the build this decision diffed against (`null` when there was none).
   * Absent whenever the API sent no `diffScope` (an older API, or a gate-off build).
   */
  diffScope?: BuildStatus['diffScope'];
  /**
   * Per platform the run was asked for: whether its app build `arrived`, where the app build came
   * from (`appBuild`), the capture plan (`capture`, read off the stored decision, so a canceled
   * build still has it) and `storiesInBundle`. See ../types' BuildStatusPlatform.
   * With the list of stories (commands/view/readStoriesDiffScope) beside them: one record per story,
   * `diffScopeStories`, or why the list is not whole or not available. `web` has no such list.
   */
  platforms?: {
    android?: BuildStatusPlatform & StoriesOfDiffScopeOfPlatform;
    ios?: BuildStatusPlatform & StoriesOfDiffScopeOfPlatform;
    web?: BuildStatusPlatform;
  } | null;
  /**
   * Present when the review could not be read: the cause as a short code (`authRefused`,
   * `http<status>`, the service's own error type, `requestFailed`). No story then carries
   * `comments` or `pictures`.
   */
  reviewIncomplete?: string;
};

/**
 * `sherlo view --json`'s entire output: the record, pretty-printed, and nothing
 * else - no header, no colour, no url line. It is meant to be piped and parsed,
 * so the bytes are exactly `JSON.stringify(json, null, 2)`.
 */
export function renderViewJson(json: ViewJson): string {
  return JSON.stringify(json, null, 2);
}

/* ========================================================================== */
/* The stories table (human-readable, no `--json`)                           */
/* ========================================================================== */

/**
 * The per-story table `sherlo view` prints (without `--json`) under the
 * check sentence. Plain and aligned: three columns, one row per story, widths
 * driven by the widest cell actually present, the header's own words included.
 *
 * The status column says each story's status in plain words (`needs review`,
 * `no changes`), never the wire's own (./verdictCloser's storyStatusWord).
 *
 * A `review-required` row's baseline column carries the reason instead of a
 * test number - there IS no baseline for that story (see
 * ViewStory.baseline), and printing blank there would read as an
 * omission rather than the answer.
 */
export function renderStoriesTable(stories: ViewStory[], holds: ScreenKind = 'stories'): string[] {
  if (stories.length === 0) return [];

  const rows = stories.map((story) => ({
    name: story.name,
    status: storyStatusWord(story.status),
    baseline: baselineCell(story),
  }));

  const header = {
    name: holds === 'scenes' ? 'SCENE' : 'STORY',
    status: 'STATUS',
    baseline: 'BASELINE',
  };
  const lines = [header, ...rows];
  const nameWidth = Math.max(...lines.map((line) => line.name.length)) + 2;
  const statusWidth = Math.max(...lines.map((line) => line.status.length)) + 2;

  return lines.map(
    (line) => line.name.padEnd(nameWidth) + line.status.padEnd(statusWidth) + line.baseline
  );
}

function baselineCell(story: ViewStory): string {
  if (story.baseline) return `Test ${story.baseline.buildIndex}`;
  if (story.reason === 'two-baselines' && story.candidates) {
    return `two baselines (${story.candidates.map((c) => `Test ${c.buildIndex}`).join(', ')})`;
  }
  return '-';
}
