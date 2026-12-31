import { throwError, type BuildReview, type BuildStatus } from '../../helpers';
import { emit } from '../../seams';
import type { ViewJson } from '../../render';
import type { StoriesOfDiffScopeByPlatform } from './readStoriesDiffScope';
import type { BuildReviewRead } from './readBuildReview';
import { countNoPicture } from '../test/sparseBuildVerdict';
import { readBuildScreenKind } from '../test/waitForBuildResult';

/**
 * EVERYTHING `sherlo view` PRINTS about a build it has already read - and it
 * performs no read of its own.
 *
 * Split out of ./view for one reason: it makes the command's transcript
 * renderable. A `view` run does exactly one thing to the outside world - it asks
 * the backend for one build's status - so a producer that supplies that ONE
 * answer and calls this function is running the shipped print path, not a
 * re-implementation of it (see ./renderViewTranscript). Nothing here awaits,
 * fetches, or reads the process.
 *
 * TWO DISTINCT OUTPUTS, NOT ONE OUTPUT WITH AN OPTIONAL TAIL.
 *
 * `--json` prints ONLY the record (see render/buildView's ViewJson) - no
 * header, no colour, no url line - because it is meant to be piped and parsed,
 * the way `gh ... --json` is, and mixing it with the human header would make
 * every consumer re-find the JSON inside prose. Without `--json` the command
 * prints for a person: which test, the tally, the verdict section `--wait` ends
 * with, the per-story table (when the test has stories), then the link.
 */
export function printBuildView({
  build,
  buildIndex,
  url,
  printJson,
  storiesOfDiffScope = {},
  reviewRead,
  newest,
}: {
  build: BuildStatus;
  buildIndex: number;
  url: string;
  /** `--json`: print the record instead of the human view. */
  printJson: boolean;
  /** The stories of each platform, read for `--json` only; the human view never shows them. */
  storiesOfDiffScope?: StoriesOfDiffScopeByPlatform;
  /** What people said, read for `--json` only, and only for a test that has stories. */
  reviewRead?: BuildReviewRead;
  /** Set when no number was given and the newest test was picked. */
  newest?: NewestPick;
}): void {
  if (printJson) {
    const picked = newest && { branch: newest.branch, url };
    const json = viewJsonOf(build, buildIndex, picked, storiesOfDiffScope, reviewRead);
    emit({ kind: 'build-view-json', json });
    return;
  }

  if (newest) emit({ kind: 'build-view-newest', buildIndex, ...newest });
  emit({ kind: 'build-view-header', buildIndex, runStatus: build.runStatus });

  // A build that has not written its counts yet prints no tally rather than four
  // zeros, which would read as a finished build that recorded nothing.
  if (build.viewStatusesCount) {
    emit({ kind: 'build-view-tally', counts: build.viewStatusesCount });
  }

  // A test still running has no verdict yet: it ends on the next step, which carries the link and
  // the command that waits for the verdict - the same ending as a `sherlo test` that did not wait.
  if (isStillRunning(build.runStatus)) {
    emit({ kind: 'results-url', url, testIndex: buildIndex });
    return;
  }

  const holds = readBuildScreenKind(build);
  emit({
    kind: 'build-view-status',
    runStatus: build.runStatus,
    status: build.status,
    counts: build.viewStatusesCount,
    holds,
    noPicture: countNoPicture(build),
  });

  // Absent, not empty: a build with no view rows yet (queued, or errored before
  // any capture) prints no table rather than a header with nothing under it.
  if (build.stories && build.stories.length > 0) {
    emit({ kind: 'blank-line' });
    emit({ kind: 'build-view-stories-table', stories: build.stories, holds });
  }

  emit({ kind: 'blank-line' });
  emit({ kind: 'results-url', url });
}

/** The newest test a `view` given no number picked: its branch, and whether that was asked for. */
export type NewestPick = { branch: string | null; askedByBranch: boolean };

/** A test that has not ended: queued, waiting for its app builds, or running. */
function isStillRunning(runStatus: string): boolean {
  return !['finished', 'error', 'canceled'].includes(runStatus);
}

/**
 * `sherlo view --json`'s record, lifted off the build and review reads - every value copied as is,
 * nothing defaulted, derived or filled in, so an absent field stays absent and a `null` stays
 * `null`. Written out rather than spread so a reader sees exactly which of `getBuildStatus`'s
 * fields the record speaks about, in the order it prints them. The two renames are the record's
 * own plain words: `commit` from the frozen `gitInfo` (`sherlo view` opened nothing, so the build's
 * own git identity is the only one it can print), and `runError` with the platform it names.
 */
function viewJsonOf(
  build: BuildStatus,
  buildIndex: number,
  newest: ViewJson['newest'],
  storiesOfDiffScope: StoriesOfDiffScopeByPlatform,
  reviewRead: BuildReviewRead | undefined
): ViewJson {
  return {
    runStatus: build.runStatus,
    buildIndex,
    newest,
    commit: build.gitInfo
      ? {
          sha: build.gitInfo.commitHash,
          branch: build.gitInfo.branchName,
          dirty: build.gitInfo.isDirty,
        }
      : undefined,
    showsOnlyBranchChanges: build.showsOnlyBranchChanges,
    mainBranch: build.mainBranch,
    ciRun: build.ciRun,
    runError: build.runError
      ? { code: build.runError, platform: build.runErrorPlatform ?? undefined }
      : undefined,
    devices: build.devices,
    viewStatusesCount: build.viewStatusesCount,
    stories:
      reviewRead && 'review' in reviewRead
        ? withReview(build.stories, reviewRead.review)
        : build.stories,
    diffScope: build.diffScope,
    platforms: build.platforms
      ? {
          ...(build.platforms.android && {
            android: { ...build.platforms.android, ...storiesOfDiffScope.android },
          }),
          ...(build.platforms.ios && {
            ios: { ...build.platforms.ios, ...storiesOfDiffScope.ios },
          }),
          ...(build.platforms.web && { web: build.platforms.web }),
        }
      : build.platforms,
    ...(reviewRead && 'reviewIncomplete' in reviewRead && reviewRead),
  };
}

/** Each story with what people said about it, matched by name. */
function withReview(stories: BuildStatus['stories'], review: BuildReview): ViewJson['stories'] {
  const reviewed = new Map(review.stories.map((story) => [story.name, story]));

  return stories?.map((story) => {
    const said = reviewed.get(story.name);
    if (!said) return { ...story, comments: [] };
    const { viewId, comments, pictures } = said;
    return { ...story, ...(viewId && { viewId }), comments, pictures };
  });
}

/**
 * What `sherlo view` says about a build index the backend does not know, and the
 * end of that run.
 *
 * It lives beside the print path rather than inside ./view for the same reason
 * the print path itself does: it is one of the two things the command can produce
 * from one read, so a producer that renders the command's transcripts has to be
 * able to reach it without dragging in token resolution and config validation.
 */
export function refuseBuildNotFound(buildIndex: number): never {
  throwError({
    message:
      `Test ${buildIndex} does not exist in this project. ` +
      'Check the number (it is the b= value of a Sherlo URL) and the token.',
  });
}

/** No test to pick: none yet, none from the branch, or none among the tests the service searched. */
export function refuseNoNewestBuild(
  branch: string | undefined,
  olderBuildsNotSearched: boolean
): never {
  const from = branch === undefined ? '' : ` from branch \`${branch}\``;

  if (olderBuildsNotSearched) {
    throwError({
      message:
        `None of the project's newest tests is${from}; older tests were not searched. ` +
        "Give the test's number, e.g. `npx sherlo view 7`.",
    });
  }

  const next =
    branch === undefined
      ? 'Run `npx sherlo test` to open one, and check the token.'
      : 'Check the branch name and the token.';
  throwError({ message: `This project has no test${from}. ${next}` });
}

/** The service is older than the newest-test lookup. */
export function refuseNewestUnknownToService(): never {
  throwError({
    message:
      'Sherlo cannot look up the newest test yet. ' +
      "Give the test's number, e.g. `npx sherlo view 7`.",
  });
}
