/**
 * `sherlo review <test>` - an agent reviews the screens of a finished test, as the person logged in
 * with `sherlo login`. With no decision flag it lists the screens that wait and writes nothing.
 *
 * Only the saved login is used: the service takes an agent's review from nobody else, so neither
 * SHERLO_TOKEN nor a CI identity is read. The project is the config's `projectId`. Everything that
 * can be refused is refused before the first write. Whether agents may review the project at all is
 * the service's to say (`agentReviewsOff`).
 */
import { AuthError, EXIT_ERROR, getAppBuildUrl, reporting, throwError } from '../../helpers';
import { emit, printTheLogoInATerminal } from '../../seams';
import {
  APPROVE_ALL_OPTION,
  APPROVE_OPTION,
  COMMENT_OPTION,
  JSON_OPTION,
  REJECT_OPTION,
} from '../../constants';
import type { Options } from '../../types';
import { refuseRejectedLogin, resolveLogin } from '../shared';
import resolveBuildIndex from '../shared/resolveBuildIndex';
import resolveConfigProject from '../shared/resolveConfigProject';
import { readBuildStatus } from '../test/waitForBuildResult';
import { THIS_COMMAND } from './constants';
import { readScreensToReview, readWaitingScreens } from './readScreensToReview';
import {
  COMMENT_REQUIRED,
  refuseBuildNotFinished,
  refuseBuildNotFound,
  refuseBuildNotReviewable,
} from './refuseReviewError';
import sendReview from './sendReview';

async function review(
  testArgument: string | undefined,
  passedOptions: Options<THIS_COMMAND>
): Promise<void> {
  // `--json` prints the record and nothing else, so no logo even in a terminal.
  const printJson = passedOptions[JSON_OPTION] === true;
  if (!printJson) printTheLogoInATerminal(passedOptions.projectRoot);

  const buildIndex = resolveBuildIndex(testArgument, THIS_COMMAND);
  const decision = resolveDecision(passedOptions);

  const { token } = resolveLogin(THIS_COMMAND);
  const { teamId, projectIndex } = resolveConfigProject(passedOptions, 'no test to review');
  const test = { token, teamId, projectIndex, buildIndex };

  reporting.setTag('build_index', String(buildIndex));

  const build = await readBuildStatus(test).catch((error: Error) => {
    if (error instanceof AuthError) refuseRejectedLogin();
    throw error;
  });
  if (!build) refuseBuildNotFound(buildIndex);
  // A run that ended without finishing never will, so it is not told to wait.
  if (build.runStatus === 'error' || build.runStatus === 'canceled') {
    refuseBuildNotReviewable(buildIndex);
  }
  if (build.runStatus !== 'finished') refuseBuildNotFinished(buildIndex);

  const stories = build.stories ?? [];
  const url = getAppBuildUrl({ buildIndex, projectIndex, teamId });

  if (!decision) {
    const listed = await readWaitingScreens(test, stories);
    emit({
      kind: printJson ? 'review-waiting-json' : 'review-waiting',
      record: { test: buildIndex, url, ...listed },
    });
    return;
  }

  const { screenNames, status, comment } = decision;
  const { screens, leftOut } = await readScreensToReview(test, stories, screenNames);
  const sent = await sendReview(test, screens, { status, comment });

  emit({
    kind: printJson ? 'review-json' : 'review-result',
    record: {
      test: buildIndex,
      url,
      decision: status === 'approved' ? 'approved' : 'rejected',
      ...sent,
      leftOut,
    },
  });

  if (sent.notReviewed.length > 0) process.exitCode = EXIT_ERROR;
}

export default review;

/* ========================================================================== */

/**
 * At most one of `--approve`, `--approve-all` and `--reject`, and a comment where one is due.
 * `undefined` when none is passed: the call only lists.
 */
function resolveDecision(passedOptions: Options<THIS_COMMAND>):
  | {
      screenNames: string[] | undefined;
      status: 'approved' | 'reported';
      comment: string | undefined;
    }
  | undefined {
  const approve = passedOptions[APPROVE_OPTION];
  const approveAll = passedOptions[APPROVE_ALL_OPTION];
  const reject = passedOptions[REJECT_OPTION];
  const decisions = [approve, approveAll, reject].filter(Boolean).length;

  if (decisions === 0) {
    if (passedOptions[COMMENT_OPTION] !== undefined) {
      throwError({
        message:
          '`--comment` goes with a decision: add `--approve`, `--approve-all` or `--reject`.',
      });
    }
    return undefined;
  }

  if (decisions > 1) {
    throwError({
      message:
        'Pass exactly one of these:\n' +
        '  --approve "<screen>" ...   approve the screens you name\n' +
        '  --approve-all              approve every screen that waits\n' +
        '  --reject "<screen>" ... --comment "what is wrong"',
    });
  }

  const comment = passedOptions[COMMENT_OPTION]?.trim() || undefined;
  if (reject && !comment) {
    throwError({ message: COMMENT_REQUIRED });
  }

  return {
    screenNames: reject ?? approve,
    status: reject ? 'reported' : 'approved',
    comment,
  };
}
